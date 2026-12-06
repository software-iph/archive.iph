// Creates a main admin of the archive.
// Usage (from the server folder):  npm run create-admin -- "admin@iph.ly" "الاسم" "password"
import dotenv from "dotenv";
dotenv.config();
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const [email, name, password] = process.argv.slice(2);
if (!email || !name || !password) {
  console.error('Usage: npm run create-admin -- "email" "name" "password"');
  process.exit(1);
}
if (password.length < 6) {
  console.error("Password must be at least 6 characters.");
  process.exit(1);
}

const prisma = new PrismaClient();
(async () => {
  const exists = await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } } });
  if (exists) {
    console.error(`A user with ${email} already exists.`);
    process.exitCode = 1;
    return;
  }
  const user = await prisma.user.create({
    data: { email: email.toLowerCase(), name, role: "ADMIN", password: await bcrypt.hash(password, 10) },
  });
  console.log(`Main admin created: ${user.email} (id ${user.id})`);
})().finally(() => prisma.$disconnect());
