// Turns off the authenticator for one account (for example the main admin lost their phone).
// The user will scan a new QR code at the next sign-in.
// Usage (from the server folder):  npm run reset-mfa -- "admin@iph.ly"
import dotenv from "dotenv";
dotenv.config();
import { PrismaClient } from "@prisma/client";

const [email] = process.argv.slice(2);
if (!email) {
  console.error('Usage: npm run reset-mfa -- "email"');
  process.exit(1);
}

const prisma = new PrismaClient();
(async () => {
  const user = await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } } });
  if (!user) {
    console.error(`No user with ${email}.`);
    process.exitCode = 1;
    return;
  }
  await prisma.user.update({ where: { id: user.id }, data: { totpEnabled: false, totpSecret: null, totpLastStep: null, tokenVersion: { increment: 1 } } });
  await prisma.archiveLog.create({
    data: { userId: null, action: "MFA_RESET", entityType: "user", entityId: user.id, ownerId: user.createdById ?? user.id, details: { email: user.email, by: "server script" } },
  });
  console.log(`Two-step sign-in reset for ${user.email}. They will set it up again at the next sign-in.`);
})().finally(() => prisma.$disconnect());
