// Reads the text of uploaded PDF and Word files so the search can find words inside them.
// Runs in the background: after each upload and once when the server starts (for older files).
// Scanned PDFs (pictures of paper) have no text; they would need OCR, which is not done here.
import fs from "fs";
import path from "path";
import type { PrismaClient } from "@prisma/client";
// Import the library file directly: the package's index runs a self-test when loaded.
import pdfParse from "pdf-parse/lib/pdf-parse.js";
import mammoth from "mammoth";

const MAX_CHARS = 200_000;
const READABLE = new Set([".pdf", ".docx"]);

// Character classes built from code points so the source has no invisible characters.
const ch = (code: number) => String.fromCharCode(code);
const ARABIC = new RegExp(`[${ch(0x0600)}-${ch(0x06ff)}]`);
// Diacritics (064B-065F, 0670), tatweel (0640) and invisible direction marks.
const NOISE = new RegExp(
  `[${ch(0x064b)}-${ch(0x065f)}${ch(0x0670)}${ch(0x0640)}${ch(0x200b)}-${ch(0x200f)}${ch(0x202a)}-${ch(0x202e)}${ch(0x2066)}-${ch(0x2069)}]`,
  "g",
);

// One spelling for letters that PDFs and keyboards write differently.
const FOLD: [number[], number][] = [
  [[0x06cc, 0x0649], 0x064a],                 // Persian yeh, alef maksura -> yeh
  [[0x06a9], 0x0643],                         // Persian kaf -> kaf
  [[0x0622, 0x0623, 0x0625, 0x0671], 0x0627], // alef with madda / hamza / wasla -> alef
];
const FOLD_RULES = FOLD.map(([from, to]) => [new RegExp(`[${from.map(ch).join("")}]`, "g"), ch(to)] as const);
export const foldArabic = (s: string) => FOLD_RULES.reduce((acc, [re, to]) => acc.replace(re, to), s);

/** Make extracted text searchable: join Arabic letter forms, drop marks, squeeze spaces. */
export const normalizeText = (raw: string) => {
  const text = foldArabic(raw.normalize("NFKC").replace(NOISE, "")).replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  if (!ARABIC.test(text)) return text.slice(0, MAX_CHARS);
  // Some PDFs store Arabic in visual order (letters reversed). Keep a reversed copy of
  // each Arabic word too, so the search works for both kinds of PDF.
  const reversed = text
    .split("\n")
    .map(line => line.split(" ").map(w => (ARABIC.test(w) ? [...w].reverse().join("") : w)).reverse().join(" "))
    .join("\n");
  return `${text}\n\n${reversed}`.slice(0, MAX_CHARS);
};

/** The search words, cleaned the same way (without the reversed copy). */
export const cleanQuery = (q: string) => q.normalize("NFKC").replace(NOISE, "").replace(/\s+/g, " ").trim();

/** Search words for the file text (same letter folding as the stored text). */
export const fileQuery = (q: string) => foldArabic(cleanQuery(q));

export const extractText = async (filePath: string) => {
  const ext = path.extname(filePath).toLowerCase();
  const buf = await fs.promises.readFile(filePath);
  if (ext === ".pdf") return normalizeText((await pdfParse(buf)).text || "");
  if (ext === ".docx") return normalizeText((await mammoth.extractRawText({ buffer: buf })).value || "");
  return "";
};

export function startTextIndexer(prisma: PrismaClient, uploadRoot: string) {
  let running = false;
  let again = false;

  const run = async () => {
    if (running) { again = true; return; }
    running = true;
    try {
      do {
        again = false;
        const pending = await prisma.archiveFile.findMany({
          where: { textContent: null, deletedAt: null },
          select: { id: true, storedName: true, originalName: true },
          take: 50,
          orderBy: { id: "asc" },
        });
        for (const f of pending) {
          let text = "";
          if (READABLE.has(path.extname(f.storedName).toLowerCase())) {
            try {
              text = await extractText(path.join(uploadRoot, f.storedName));
            } catch (e: any) {
              console.warn(`Could not read text of "${f.originalName}": ${e?.message || e}`);
            }
          }
          // "" = checked, nothing to search (images, Excel, scanned PDF, unreadable).
          await prisma.archiveFile.update({ where: { id: f.id }, data: { textContent: text } });
        }
        if (pending.length === 50) again = true;
      } while (again);
    } catch (e) {
      console.error("text indexer failed", e);
    } finally {
      running = false;
    }
  };

  setTimeout(run, 2000); // files uploaded before this feature existed
  setInterval(run, 5 * 60_000).unref(); // safety net for anything missed
  return { indexNewFiles: () => { void run(); } };
}
