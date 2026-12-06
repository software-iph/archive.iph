// أرشيف بريد مجلس الإدارة — standalone archive server.
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
dotenv.config();

import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { registerArchiveRoutes } from "./archive";
import { registerMfa } from "./mfa";

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  console.error("JWT_SECRET is not set. Add it to server/.env before starting the server.");
  process.exit(1);
}
const TOKEN_TTL_SECONDS = Number(process.env.JWT_EXPIRES_HOURS || 12) * 3600;
const MIN_PASSWORD_LENGTH = 6;
const PORT = Number(process.env.PORT || 3002);

const app = express();
const allowedOrigins = process.env.CORS_ORIGIN?.split(",").map(o => o.trim()).filter(Boolean);
app.use(cors(allowedOrigins && allowedOrigins.length > 0 ? { origin: allowedOrigins } : undefined));
app.use(express.json());

const prisma = new PrismaClient();

// A full session. "mfa: true" means the user passed the authenticator step.
const issueSession = (user: { id: number; role: string; name: string | null; email: string }, mfa = true) => ({
  token: jwt.sign({ id: user.id, role: user.role, mfa }, JWT_SECRET, { expiresIn: TOKEN_TTL_SECONDS }),
  user: { id: user.id, name: user.name, email: user.email, role: user.role },
});

const mfa = registerMfa(app, prisma, JWT_SECRET, user => {
  archiveLog(user.id, "LOGIN", "user", user.id, (user as any).createdById ?? user.id, { email: user.email, mfa: true });
  return issueSession(user);
}, () => archiveLog);

// Verifies the token and reloads the user, so disabled accounts are refused at once.
const authenticate = async (req: any, res: any, next: any) => {
  const token = req.header("Authorization")?.replace("Bearer ", "");
  if (!token) return res.status(401).json({ error: "يجب تسجيل الدخول" });
  let payload: any;
  try {
    payload = jwt.verify(token, JWT_SECRET);
    if (typeof payload !== "object" || !payload.exp || payload.purpose) throw new Error("not a session token");
  } catch {
    return res.status(401).json({ error: "انتهت الجلسة، سجل الدخول مرة أخرى" });
  }
  const user = await prisma.user.findUnique({ where: { id: Number(payload.id) }, select: { id: true, role: true, isActive: true } });
  if (!user || !user.isActive) return res.status(401).json({ error: "الحساب غير موجود أو موقوف" });
  // Admins and folder owners must have passed the authenticator step (e.g. someone who became an owner after signing in).
  if (payload.mfa !== true && (await mfa.requiresMfa(user))) {
    return res.status(401).json({ error: "يجب تفعيل التحقق بخطوتين. سجل الدخول مرة أخرى", code: "MFA_REQUIRED" });
  }
  req.user = user;
  next();
};

app.post("/api/auth/login", async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) return res.status(400).json({ error: "البريد الإلكتروني أو كلمة المرور غير صحيحة" });
    const user = await prisma.user.findFirst({ where: { email: { equals: String(email).trim(), mode: "insensitive" } } });
    if (!user || !(await bcrypt.compare(String(password), user.password))) {
      return res.status(400).json({ error: "البريد الإلكتروني أو كلمة المرور غير صحيحة" });
    }
    if (!user.isActive) return res.status(403).json({ error: "هذا الحساب موقوف" });
    // Admins and folder owners continue to the authenticator step.
    if (await mfa.requiresMfa(user)) {
      return res.json({ mfa: user.totpEnabled ? "verify" : "setup", mfaToken: mfa.mfaTokenFor(user.id) });
    }
    archiveLog(user.id, "LOGIN", "user", user.id, user.createdById ?? user.id, { email: user.email });
    res.json(issueSession(user, false));
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "فشل تسجيل الدخول" });
  }
});

// Any user can change their own password.
app.put("/api/auth/password", authenticate, async (req: any, res: any) => {
  const { currentPassword, newPassword } = req.body || {};
  const user = await prisma.user.findUnique({ where: { id: req.user.id } });
  if (!user || !(await bcrypt.compare(String(currentPassword || ""), user.password))) {
    return res.status(400).json({ error: "كلمة المرور الحالية غير صحيحة" });
  }
  if (String(newPassword || "").length < MIN_PASSWORD_LENGTH) {
    return res.status(400).json({ error: `كلمة المرور ${MIN_PASSWORD_LENGTH} أحرف على الأقل` });
  }
  await prisma.user.update({ where: { id: user.id }, data: { password: await bcrypt.hash(String(newPassword), 10) } });
  archiveLog(user.id, "USER_UPDATE", "user", user.id, user.createdById ?? user.id, { email: user.email, password: "changed" });
  res.json({ success: true });
});

const { log: archiveLog } = registerArchiveRoutes(app, prisma, authenticate);

app.use((err: any, req: any, res: any, next: any) => {
  console.error(err);
  if (res.headersSent) return next(err);
  res.status(500).json({ error: "حدث خطأ في الخادم" });
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Archive server running on http://0.0.0.0:${PORT}`);
});
