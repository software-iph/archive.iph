// Two-step sign-in with an authenticator app (Google Authenticator, Microsoft Authenticator, ...).
// Standard TOTP (RFC 6238): SHA-1, 6 digits, 30-second steps.
// Required for the main admin and for every folder owner.
import crypto from "crypto";
import jwt from "jsonwebtoken";
import QRCode from "qrcode";
import type { Express } from "express";
import type { PrismaClient } from "@prisma/client";
import { say } from "./lang";

const ISSUER = process.env.MFA_ISSUER || "IPH Archive";
const STEP_SECONDS = 30;
const DIGITS = 6;
const MFA_TOKEN_MINUTES = 10;
const MAX_FAILED = 5;
const LOCK_MINUTES = 5;

// ---------- base32 (the format authenticator apps use for the key) ----------
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export const base32Encode = (buf: Buffer) => {
  let bits = 0, value = 0, out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
};

export const base32Decode = (s: string) => {
  const clean = s.toUpperCase().replace(/=+$/, "").replace(/\s+/g, "");
  let bits = 0, value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = B32.indexOf(ch);
    if (idx < 0) throw new Error("bad base32");
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
};

// ---------- TOTP ----------
export const codeAt = (secret: Buffer, step: number) => {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const h = crypto.createHmac("sha1", secret).update(counter).digest();
  const offset = h[h.length - 1] & 0x0f;
  const bin = ((h[offset] & 0x7f) << 24) | (h[offset + 1] << 16) | (h[offset + 2] << 8) | h[offset + 3];
  return String(bin % 10 ** DIGITS).padStart(DIGITS, "0");
};

const currentStep = () => Math.floor(Date.now() / 1000 / STEP_SECONDS);

/** Returns the matched step (allowing one step of clock drift each way), or null. */
export const checkCode = (secret: Buffer, code: string, lastStep: number | null) => {
  if (!/^\d{6}$/.test(code)) return null;
  const now = currentStep();
  for (const step of [now - 1, now, now + 1]) {
    if (lastStep !== null && step <= lastStep) continue; // a code cannot be used twice
    const expected = codeAt(secret, step);
    if (crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(code))) return step;
  }
  return null;
};

// ---------- the key is stored encrypted ----------
const keyFor = (jwtSecret: string) =>
  crypto.createHash("sha256").update(process.env.MFA_ENCRYPTION_KEY || `mfa:${jwtSecret}`).digest();

const encrypt = (plain: string, key: Buffer) => {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), data].map(b => b.toString("base64")).join(".");
};

const decrypt = (stored: string, key: Buffer) => {
  const [iv, tag, data] = stored.split(".").map(s => Buffer.from(s, "base64"));
  const d = crypto.createDecipheriv("aes-256-gcm", key, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(data), d.final()]).toString("utf8");
};

// ---------- routes ----------
type LogFn = (actor: number | null, action: string, entityType: string, entityId: number | null, ownerId: number | null, details?: Record<string, any>) => any;

export function registerMfa(
  app: Express,
  prisma: PrismaClient,
  jwtSecret: string,
  issueSession: (user: { id: number; role: string; name: string | null; email: string; tokenVersion: number }) => any,
  getLog: () => LogFn,
) {
  const key = keyFor(jwtSecret);
  const failed = new Map<number, { count: number; until: number }>();

  /** The main admin and every folder owner may manage users. */
  const managesUsers = async (user: { id: number; role: string }) =>
    user.role === "ADMIN" ||
    (await prisma.archiveFolder.count({ where: { ownerId: user.id, deletedAt: null } })) > 0;

  /** Everyone who signs in with a password uses two-step sign-in (password + authenticator app). */
  const requiresMfa = async (_user: { id: number; role: string }) => true;

  /** Short-lived token proving the password was correct; only good for the MFA step. */
  const mfaTokenFor = (userId: number) =>
    jwt.sign({ id: userId, purpose: "mfa" }, jwtSecret, { expiresIn: MFA_TOKEN_MINUTES * 60 });

  const userFromMfaToken = async (token: unknown) => {
    try {
      const p: any = jwt.verify(String(token || ""), jwtSecret);
      if (p?.purpose !== "mfa") throw new Error("wrong purpose");
      const user = await prisma.user.findUnique({ where: { id: Number(p.id) } });
      if (!user || !user.isActive) return null;
      return user;
    } catch {
      return null;
    }
  };

  // Step 2a (first time): create a key and show it as a QR code.
  app.post("/api/auth/mfa/setup", async (req, res) => {
    const user = await userFromMfaToken(req.body?.mfaToken);
    if (!user) return res.status(401).json({ error: say(req, "انتهت المهلة، سجل الدخول مرة أخرى", "Time ran out. Please sign in again") });
    if (user.totpEnabled) return res.status(400).json({ error: say(req, "التحقق بخطوتين مفعل من قبل", "Two-step sign-in is already set up") });

    // Reuse a key that was created but not confirmed yet, so the QR code stays the same
    // if the page is reloaded or the request is sent twice.
    let secret = "";
    if (user.totpSecret) {
      try { secret = decrypt(user.totpSecret, key); } catch { secret = ""; }
    }
    if (!secret) {
      secret = base32Encode(crypto.randomBytes(20));
      await prisma.user.update({ where: { id: user.id }, data: { totpSecret: encrypt(secret, key), totpLastStep: null } });
    }
    const label = encodeURIComponent(`${ISSUER}:${user.email}`);
    const uri = `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(ISSUER)}&algorithm=SHA1&digits=${DIGITS}&period=${STEP_SECONDS}`;
    const qr = await QRCode.toDataURL(uri, { margin: 1, width: 240, color: { dark: "#2a1d18", light: "#ffffff" } });
    res.json({ qr, secret: secret.replace(/(.{4})/g, "$1 ").trim(), issuer: ISSUER, account: user.email });
  });

  // Step 2b: check the 6-digit code. Turns MFA on the first time, then signs in.
  app.post("/api/auth/mfa/verify", async (req, res) => {
    const user = await userFromMfaToken(req.body?.mfaToken);
    if (!user) return res.status(401).json({ error: say(req, "انتهت المهلة، سجل الدخول مرة أخرى", "Time ran out. Please sign in again") });
    if (!user.totpSecret) return res.status(400).json({ error: say(req, "لم يتم إعداد التطبيق بعد", "The authenticator app is not set up yet") });

    const lock = failed.get(user.id);
    if (lock && lock.until > Date.now()) {
      return res.status(429).json({ error: say(req, `محاولات كثيرة خاطئة. حاول بعد ${LOCK_MINUTES} دقائق`, `Too many wrong attempts. Try again in ${LOCK_MINUTES} minutes`) });
    }

    let secret: Buffer;
    try {
      secret = base32Decode(decrypt(user.totpSecret, key));
    } catch {
      return res.status(500).json({ error: say(req, "تعذر قراءة مفتاح التحقق. اطلب من المسؤول إعادة ضبطه", "Could not read the authenticator key. Ask the admin to reset it") });
    }
    const code = String(req.body?.code || "").replace(/\s+/g, "");
    const step = checkCode(secret, code, user.totpLastStep);
    if (step === null) {
      // After MAX_FAILED wrong codes in a row, wait LOCK_MINUTES.
      const count = (lock?.count || 0) + 1;
      failed.set(user.id, count >= MAX_FAILED
        ? { count: 0, until: Date.now() + LOCK_MINUTES * 60_000 }
        : { count, until: 0 });
      return res.status(400).json({ error: say(req, "الرمز غير صحيح أو انتهت صلاحيته", "The authenticator code is wrong or has expired") });
    }
    failed.delete(user.id);

    const firstTime = !user.totpEnabled;
    await prisma.user.update({ where: { id: user.id }, data: { totpEnabled: true, totpLastStep: step } });
    if (firstTime) getLog()(user.id, "MFA_ENABLE", "user", user.id, user.createdById ?? user.id, { email: user.email });
    res.json(issueSession(user));
  });

  return { requiresMfa, managesUsers, mfaTokenFor };
}
