// Sets a new password for an account (for example the main admin forgot it).
// The password is typed at a prompt (hidden), so it is not saved in the shell history.
// Usage (from the server folder):
//   npm run reset-password                 -> lists the main admin accounts
//   npm run reset-password -- "email"      -> asks for the new password
import dotenv from "dotenv";
dotenv.config();
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import readline from "readline";

const ask = (question: string): Promise<string> =>
  new Promise(resolve => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const out = rl as any;
    out._writeToOutput = (s: string) => { if (s.includes(question)) process.stdout.write(s); };
    rl.question(question, answer => { rl.close(); process.stdout.write("\n"); resolve(answer); });
  });

const prisma = new PrismaClient();
(async () => {
  const [email] = process.argv.slice(2);
  if (!email) {
    const admins = await prisma.user.findMany({ where: { role: "ADMIN" }, select: { email: true, name: true, isActive: true } });
    if (admins.length === 0) console.log("No main admin yet. Create one:  npm run create-admin -- \"email\" \"name\" \"password\"");
    else {
      console.log("Main admin accounts:");
      for (const a of admins) console.log(`  ${a.email}  ${a.name ?? ""}${a.isActive ? "" : "  (disabled)"}`);
      console.log('New password:  npm run reset-password -- "email"');
    }
    return;
  }
  const user = await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } } });
  if (!user) { console.error(`No user with ${email}.`); process.exitCode = 1; return; }

  const pass1 = await ask("New password (hidden): ");
  if (pass1.length < 6) { console.error("Password must be at least 6 characters."); process.exitCode = 1; return; }
  const pass2 = await ask("Same password again: ");
  if (pass1 !== pass2) { console.error("The two passwords are different. Nothing changed."); process.exitCode = 1; return; }

  // tokenVersion + 1: everyone signed in with the old password is signed out
  await prisma.user.update({
    where: { id: user.id },
    data: { password: await bcrypt.hash(pass1, 10), isActive: true, tokenVersion: { increment: 1 } },
  });
  await prisma.archiveLog.create({
    data: { userId: null, action: "PASSWORD_RESET", entityType: "user", entityId: user.id, ownerId: user.createdById ?? user.id, details: { email: user.email, by: "server script" } },
  });
  console.log(`New password set for ${user.email}.`);
})().finally(() => prisma.$disconnect());
