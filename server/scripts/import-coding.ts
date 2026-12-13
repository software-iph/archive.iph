// Copies the data of the old stand-alone IPH Coding System into this (merged) database.
//
//   npm run import-coding -- "postgresql://user:pass@localhost:5432/coding_db"            -> dry run, changes nothing
//   npm run import-coding -- "postgresql://user:pass@localhost:5432/coding_db" --apply    -> copies the data
//
// Options:
//   --setup-only          copy only the organisation setup (companies, additionals, levels, Ts, document types,
//                         departments); no users and no documents (e.g. when the coding system only held test data)
//   --export <file.json>  write the data to a file instead of copying it (run where the coding database is)
// The source can also be such a .json file, so the setup can be moved to a server without its database:
//   npm run import-coding -- coding-setup.json --apply
//
// What it copies: companies, additionals (divisions), levels, Ts, document types, departments, users and documents.
// Users are matched by email:
//   - an email that already exists here keeps its account (password, role, authenticator, Microsoft link);
//     it only gets its coding-system departments and documents. Role differences are listed for you to check.
//   - a new email gets a new account with the same password hash, name and role as in the coding system.
// The coding database itself is only read, never changed. Run a backup of this database first.
import dotenv from "dotenv";
dotenv.config();
import fs from "fs";
import { PrismaClient } from "@prisma/client";

const args = process.argv.slice(2);
const exportIdx = args.indexOf("--export");
const exportFile = exportIdx >= 0 ? args[exportIdx + 1] : "";
const sourceArg = args.find((a, i) => !a.startsWith("--") && (exportIdx < 0 || i !== exportIdx + 1));
const apply = args.includes("--apply");
const setupOnly = args.includes("--setup-only");
if (!sourceArg || (exportIdx >= 0 && !exportFile)) {
  console.error('Usage: npm run import-coding -- "postgresql://…/coding_db" | file.json [--setup-only] [--apply] [--export file.json]');
  process.exit(1);
}
const fromFile = sourceArg.toLowerCase().endsWith(".json");

const source = fromFile ? null : new PrismaClient({ datasources: { db: { url: sourceArg } } });
const target = new PrismaClient();

const q = <T = any>(sql: string) => source!.$queryRawUnsafe<T[]>(sql);

type Data = Record<"companies" | "divisions" | "levels" | "tgroups" | "docTypes" | "departments" | "users" | "links" | "documents", any[]>;
const load = async (): Promise<Data> => {
  if (fromFile) return JSON.parse(fs.readFileSync(sourceArg, "utf8"));
  return {
    companies: await q(`SELECT * FROM "Company" ORDER BY id`),
    divisions: await q(`SELECT * FROM "Division" ORDER BY id`),
    levels: await q(`SELECT * FROM "Level" ORDER BY id`),
    tgroups: await q(`SELECT * FROM "TGroup" ORDER BY id`),
    docTypes: await q(`SELECT * FROM "DocumentType" ORDER BY id`),
    departments: await q(`SELECT * FROM "Department" ORDER BY id`),
    users: await q(`SELECT id, name, email, password, role::text AS role, "isActive", "createdAt" FROM "User" ORDER BY id`),
    links: await q(`SELECT "A", "B" FROM "_DepartmentToUser"`), // A = department, B = user
    documents: await q(`SELECT * FROM "Document" ORDER BY id`),
  };
};

(async () => {
  const data = await load();
  if (setupOnly) { data.users = []; data.links = []; data.documents = []; }
  const { companies, divisions, levels, tgroups, docTypes, departments, users, links, documents } = data;

  if (exportFile) {
    fs.writeFileSync(exportFile, JSON.stringify(data, null, 1));
    console.log(`Wrote ${exportFile}: companies ${companies.length}, additionals ${divisions.length}, levels ${levels.length}, Ts ${tgroups.length}, ` +
      `document types ${docTypes.length}, departments ${departments.length}, users ${users.length}, documents ${documents.length}`);
    return;
  }

  const already = (await target.company.count()) + (await target.document.count()) + (await target.department.count());
  if (already > 0) {
    console.error("This database already has coding-system data (companies, departments or documents). Nothing was done.");
    process.exitCode = 1;
    return;
  }

  console.log("Coding system data found:");
  console.log(`  companies ${companies.length}, additionals ${divisions.length}, levels ${levels.length}, Ts ${tgroups.length}`);
  console.log(`  document types ${docTypes.length}, departments ${departments.length}, users ${users.length}, documents ${documents.length}`);

  // Users: match by email.
  const existing = await target.user.findMany({ select: { id: true, email: true, role: true, name: true } });
  const byEmail = new Map(existing.map(u => [u.email.toLowerCase(), u]));
  const userMap = new Map<number, number>(); // coding user id -> id here
  const toCreate: any[] = [];
  const notes: string[] = [];
  for (const u of users) {
    const email = String(u.email).trim().toLowerCase();
    const match = byEmail.get(email);
    if (match) {
      userMap.set(u.id, match.id);
      if (match.role !== u.role) notes.push(`  ${email}: role here ${match.role}, in coding system ${u.role} (kept ${match.role})`);
    } else {
      toCreate.push({ ...u, email });
      if (u.role === "ADMIN") notes.push(`  ${email}: new MAIN ADMIN (can also see every archive folder)`);
    }
  }
  console.log(`Users: ${userMap.size} already here (matched by email), ${toCreate.length} new.`);
  if (notes.length) console.log("Check these accounts:\n" + notes.join("\n"));

  if (!apply) {
    console.log("\nDry run only, nothing was changed. Add --apply to copy the data.");
    return;
  }

  await target.$transaction(async tx => {
    for (const u of toCreate) {
      const created = await tx.user.create({
        data: { name: u.name, email: u.email, password: u.password, role: u.role, isActive: u.isActive, createdAt: u.createdAt },
      });
      userMap.set(u.id, created.id);
    }
    const strip = (rows: any[]) => rows.map(r => ({ ...r }));
    await tx.company.createMany({ data: strip(companies) });
    await tx.division.createMany({ data: strip(divisions) });
    await tx.level.createMany({ data: strip(levels) });
    await tx.tGroup.createMany({ data: strip(tgroups) });
    await tx.documentType.createMany({ data: strip(docTypes) });
    await tx.department.createMany({ data: strip(departments) });

    const deptsByUser = new Map<number, number[]>();
    for (const l of links) {
      const uid = userMap.get(Number(l.B));
      if (!uid) continue;
      deptsByUser.set(uid, [...(deptsByUser.get(uid) || []), Number(l.A)]);
    }
    for (const [uid, ids] of deptsByUser) {
      await tx.user.update({ where: { id: uid }, data: { departments: { connect: ids.map(id => ({ id })) } } });
    }

    await tx.document.createMany({
      data: documents.map(d => ({ ...d, creatorId: userMap.get(d.creatorId)! })),
    });

    // Next automatic numbers continue after the copied ids.
    for (const table of ["Company", "Division", "Level", "TGroup", "DocumentType", "Department", "Document"]) {
      await tx.$executeRawUnsafe(
        `SELECT setval(pg_get_serial_sequence('"${table}"', 'id'), GREATEST(COALESCE((SELECT MAX(id) FROM "${table}"), 0), 1))`,
      );
    }
    await tx.archiveLog.create({
      data: { userId: null, action: "CODING_IMPORT", entityType: "system", details: { users: users.length, newUsers: toCreate.length, documents: documents.length } },
    });
  }, { timeout: 120_000 });

  console.log(`\nDone: copied ${documents.length} documents and ${departments.length} departments; created ${toCreate.length} users.`);
})()
  .catch(e => { console.error(e); process.exitCode = 1; })
  .finally(async () => { await source?.$disconnect(); await target.$disconnect(); });
