// أرشيف البريد — standalone archive server.
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
dotenv.config();

import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { registerArchiveRoutes } from "./archive";
import { registerMfa } from "./mfa";
import { microsoftEnabled, registerMicrosoft } from "./microsoft";

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  console.error("JWT_SECRET is not set. Add it to server/.env before starting the server.");
  process.exit(1);
}
const TOKEN_TTL_SECONDS = Number(process.env.JWT_EXPIRES_HOURS || 12) * 3600;
const MIN_PASSWORD_LENGTH = 6;
const PORT = Number(process.env.PORT || 3002);

const app = express();
// Behind nginx (same computer): take the user's real address from X-Forwarded-For.
app.set("trust proxy", "loopback");
const allowedOrigins = process.env.CORS_ORIGIN?.split(",").map(o => o.trim()).filter(Boolean);
app.use(cors(allowedOrigins && allowedOrigins.length > 0 ? { origin: allowedOrigins } : undefined));
app.use(express.json());

const prisma = new PrismaClient();

// A full session. "mfa: true" means the user passed the authenticator step.
// "tv" is the account's tokenVersion: raising it ends all older sessions.
type SessionSource = { id: number; role: string; name: string | null; email: string; tokenVersion: number };
const issueSession = (user: SessionSource, mfa = true) => ({
  token: jwt.sign({ id: user.id, role: user.role, mfa, tv: user.tokenVersion }, JWT_SECRET, { expiresIn: TOKEN_TTL_SECONDS }),
  user: { id: user.id, name: user.name, email: user.email, role: user.role },
});

// ---------- wrong-password lock ----------
// 5 wrong passwords for one account lock it for 10 minutes; 30 wrong tries from one computer
// within 15 minutes block that computer for 15 minutes.
const ACCOUNT_MAX_FAILS = 5;
const ACCOUNT_LOCK_MIN = 10;
const IP_MAX_FAILS = 30;
const IP_WINDOW_MIN = 15;
const accountFails = new Map<string, { count: number; until: number }>();
const ipFails = new Map<string, { count: number; since: number }>();

const lockMessage = (until: number) =>
  `محاولات كثيرة خاطئة. حاول بعد ${Math.max(1, Math.ceil((until - Date.now()) / 60_000))} دقيقة`;

const loginBlocked = (email: string, ip: string) => {
  const a = accountFails.get(email);
  if (a && a.until > Date.now()) return lockMessage(a.until);
  const i = ipFails.get(ip);
  if (i && i.count >= IP_MAX_FAILS && Date.now() - i.since < IP_WINDOW_MIN * 60_000) {
    return lockMessage(i.since + IP_WINDOW_MIN * 60_000);
  }
  return null;
};

const recordLoginFail = (email: string, ip: string) => {
  const a = accountFails.get(email);
  const count = (a && a.until <= Date.now() && a.until !== 0 ? 0 : a?.count || 0) + 1;
  accountFails.set(email, count >= ACCOUNT_MAX_FAILS
    ? { count: 0, until: Date.now() + ACCOUNT_LOCK_MIN * 60_000 }
    : { count, until: 0 });
  const i = ipFails.get(ip);
  if (!i || Date.now() - i.since >= IP_WINDOW_MIN * 60_000) ipFails.set(ip, { count: 1, since: Date.now() });
  else i.count++;
  return count >= ACCOUNT_MAX_FAILS;
};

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
  const user = await prisma.user.findUnique({ where: { id: Number(payload.id) }, select: { id: true, role: true, isActive: true, tokenVersion: true } });
  if (!user || !user.isActive) return res.status(401).json({ error: "الحساب غير موجود أو موقوف" });
  // Password changed, authenticator reset or account disabled since this sign-in.
  if ((payload.tv ?? 0) !== user.tokenVersion) return res.status(401).json({ error: "انتهت الجلسة، سجل الدخول مرة أخرى" });
  // Admins and folder owners must have passed the authenticator step (e.g. someone who became an owner after signing in).
  if (payload.mfa !== true && (await mfa.requiresMfa(user))) {
    return res.status(401).json({ error: "يجب تفعيل التحقق بخطوتين. سجل الدخول مرة أخرى", code: "MFA_REQUIRED" });
  }
  req.user = user;
  req.sessionMfa = payload.mfa === true;
  next();
};

app.post("/api/auth/login", async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) return res.status(400).json({ error: "البريد الإلكتروني أو كلمة المرور غير صحيحة" });
    const key = String(email).trim().toLowerCase();
    const ip = req.ip || "unknown";
    const blocked = loginBlocked(key, ip);
    if (blocked) return res.status(429).json({ error: blocked });
    const user = await prisma.user.findFirst({ where: { email: { equals: key, mode: "insensitive" } } });
    if (!user || !(await bcrypt.compare(String(password), user.password))) {
      const locked = recordLoginFail(key, ip);
      if (locked && user) archiveLog(user.id, "LOGIN_LOCKED", "user", user.id, user.createdById ?? user.id, { email: user.email, ip });
      return res.status(locked ? 429 : 400).json({
        error: locked ? `محاولات كثيرة خاطئة. تم إيقاف الدخول لهذا الحساب ${ACCOUNT_LOCK_MIN} دقائق` : "البريد الإلكتروني أو كلمة المرور غير صحيحة",
      });
    }
    accountFails.delete(key);
    if (!user.isActive) return res.status(403).json({ error: "هذا الحساب موقوف" });
    // With Microsoft sign-in on, only main admins use a password.
    if (microsoftEnabled() && user.role !== "ADMIN") {
      return res.status(400).json({ error: "استخدم زر «الدخول بحساب Microsoft»", code: "USE_MICROSOFT" });
    }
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
  if (microsoftEnabled() && req.user.role !== "ADMIN") {
    return res.status(400).json({ error: "كلمة المرور تدار من حساب Microsoft الخاص بك" });
  }
  const user = await prisma.user.findUnique({ where: { id: req.user.id } });
  if (!user || !(await bcrypt.compare(String(currentPassword || ""), user.password))) {
    return res.status(400).json({ error: "كلمة المرور الحالية غير صحيحة" });
  }
  if (String(newPassword || "").length < MIN_PASSWORD_LENGTH) {
    return res.status(400).json({ error: `كلمة المرور ${MIN_PASSWORD_LENGTH} أحرف على الأقل` });
  }
  // Raising tokenVersion signs the account out everywhere else; this browser gets a new session.
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { password: await bcrypt.hash(String(newPassword), 10), tokenVersion: { increment: 1 } },
  });
  archiveLog(user.id, "USER_UPDATE", "user", user.id, user.createdById ?? user.id, { email: user.email, password: "changed" });
  res.json({ success: true, ...issueSession(updated, req.sessionMfa === true) });
});

const { log: archiveLog } = registerArchiveRoutes(app, prisma, authenticate);

registerMicrosoft(app, prisma, {
  authenticate,
  canManageUsers: mfa.requiresMfa, // main admin or folder owner
  issueSession: user => issueSession(user, true), // Microsoft did the two-step check
  getLog: () => archiveLog,
});

app.use((err: any, req: any, res: any, next: any) => {
  console.error(err);
  if (res.headersSent) return next(err);
  res.status(500).json({ error: "حدث خطأ في الخادم" });
});

// HOST=127.0.0.1 on the server, so only nginx can reach it. Default: all network cards (development).
const HOST = process.env.HOST || "0.0.0.0";
app.listen(PORT, HOST, () => {
  console.log(`Archive server running on http://${HOST}:${PORT}`);
});
