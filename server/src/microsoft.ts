// Sign in with Microsoft (company accounts in one Entra ID tenant) and search the company directory.
//
// Who signs in how, once MS_TENANT_ID / MS_CLIENT_ID / MS_CLIENT_SECRET / MS_REDIRECT_ORIGINS are set:
//   - main admins (role ADMIN): password + authenticator app, as before. Never through Microsoft.
//   - everyone else: Microsoft only. An account must still be created in the archive first (same email);
//     having a company account alone does not give access.
// Without those settings nothing changes: everyone signs in with a password.
//
// Flow: authorization code + PKCE. The browser goes to Microsoft and comes back to /api/auth/microsoft/callback;
// the server swaps the code for the user's details directly with Microsoft (over TLS), finds the archive account,
// and hands the browser a one-minute ticket that /api/auth/microsoft/exchange turns into a normal session.
import crypto from "crypto";
import type { Express } from "express";
import type { PrismaClient } from "@prisma/client";

const LOGIN_HOST = "https://login.microsoftonline.com";
const GRAPH = "https://graph.microsoft.com/v1.0";
const CALLBACK_PATH = "/api/auth/microsoft/callback";
const COOKIE = "iph_ms_state";
const SIGNIN_MINUTES = 10; // time allowed on Microsoft's page
const TICKET_SECONDS = 60;
const SCOPES = "openid profile email User.Read";

// Read at call time (dotenv is loaded by index.ts).
const cfg = () => ({
  tenant: (process.env.MS_TENANT_ID || "").trim(),
  clientId: (process.env.MS_CLIENT_ID || "").trim(),
  secret: (process.env.MS_CLIENT_SECRET || "").trim(),
  origins: (process.env.MS_REDIRECT_ORIGINS || "").split(",").map(s => s.trim().replace(/\/+$/, "")).filter(Boolean),
});

/** True when Microsoft sign-in is configured. Then only main admins may use a password. */
export const microsoftEnabled = () => {
  const c = cfg();
  return !!(c.tenant && c.clientId && c.secret && c.origins.length);
};

const b64url = (buf: Buffer) => buf.toString("base64url");
const random = (bytes = 32) => b64url(crypto.randomBytes(bytes));

const readCookie = (header: string | undefined, name: string) => {
  for (const part of (header || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return "";
};

const decodeJwtPayload = (token: string): any => {
  const part = token.split(".")[1];
  if (!part) throw new Error("bad id_token");
  return JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
};

// Token for the app itself (directory search, sending invitations). Cached until shortly before it expires.
let appToken: { value: string; until: number } | null = null;
const getAppToken = async () => {
  if (appToken && appToken.until > Date.now() + 60_000) return appToken.value;
  const c = cfg();
  const r = await fetch(`${LOGIN_HOST}/${encodeURIComponent(c.tenant)}/oauth2/v2.0/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: c.clientId, client_secret: c.secret, grant_type: "client_credentials", scope: "https://graph.microsoft.com/.default" }),
  });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error(`token: ${j.error || r.status} ${j.error_description || ""}`);
  appToken = { value: j.access_token, until: Date.now() + Number(j.expires_in || 3000) * 1000 };
  return appToken.value;
};

// ---------- invitation email ----------
// Sent from MS_MAIL_FROM (a company mailbox, e.g. archive@iph-ly.com) through Microsoft 365.
// Needs the application permission Mail.Send (admin consent).
const mailFrom = () => (process.env.MS_MAIL_FROM || "").trim();
export const inviteMailEnabled = () => microsoftEnabled() && mailFrom().includes("@");

/**
 * Sign-in addresses for invitations, main one first.
 * The :5001 address opens from every company network (the 10.x Wi-Fi blocks 443), so it goes first.
 * MS_INVITE_ORIGIN can name a different main address.
 */
export const signInLinks = () => {
  const origins = cfg().origins;
  const wanted = (process.env.MS_INVITE_ORIGIN || "").trim().replace(/\/+$/, "");
  const main = origins.includes(wanted) ? wanted : origins.find(o => /:\d+$/.test(o)) || origins[0];
  return [main, ...origins.filter(o => o !== main)].filter(Boolean).map(o => `${o}/login`);
};

const esc = (v: string) => v.replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]!));

/** Plain text the admin can copy and send by hand (Teams, WhatsApp...) when email is not set up. */
export const inviteText = (name: string | null) => {
  const [main, ...others] = signInLinks();
  return [
    `مرحبا${name ? " " + name : ""}،`,
    "تمت إضافتك إلى أرشيف البريد.",
    `افتح الرابط: ${main}`,
    ...others.map(o => `(رابط آخر: ${o})`),
    "ثم اضغط «الدخول بحساب Microsoft» وادخل ببريد الشركة.",
  ].join("\n");
};

const inviteHtml = (name: string | null, invitedBy: string) => {
  const [main, ...others] = signInLinks();
  return `<!doctype html><html dir="rtl" lang="ar"><body style="margin:0;background:#f6f1ea;font-family:Tahoma,Arial,sans-serif;color:#2a1d18">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e7dccd">
<tr><td style="background:#541c2c;color:#ffffff;padding:22px 28px;font-size:22px;font-weight:bold">أرشيف البريد</td></tr>
<tr><td style="padding:28px;font-size:15px;line-height:1.9;text-align:right">
<p style="margin:0 0 12px">مرحبا${name ? " " + esc(name) : ""}،</p>
<p style="margin:0 0 20px">أضافك <b>${esc(invitedBy)}</b> إلى أرشيف البريد. ادخل بحساب الشركة (Microsoft)، ولا تحتاج كلمة مرور جديدة.</p>
<p style="margin:0 0 24px;text-align:center"><a href="${esc(main)}" style="display:inline-block;background:#541c2c;color:#ffffff;text-decoration:none;padding:13px 30px;border-radius:10px;font-weight:bold">فتح الأرشيف</a></p>
<p style="margin:0 0 8px">ثم اضغط <b>«الدخول بحساب Microsoft»</b>.</p>
${others.map(o => `<p style="margin:0 0 8px;color:#6b5a52;font-size:13px">رابط آخر: <a href="${esc(o)}" dir="ltr" style="color:#541c2c">${esc(o)}</a></p>`).join("")}
<p style="margin:18px 0 0;color:#6b5a52;font-size:13px">يعمل الأرشيف داخل شبكة الشركة فقط.</p>
</td></tr></table></td></tr></table></body></html>`;
};

/** Sends the invitation. Never throws: returns "sent", "off" (no sender mailbox set) or "failed". */
export const sendInvite = async (to: string, name: string | null, invitedBy: string): Promise<"sent" | "off" | "failed"> => {
  if (!inviteMailEnabled()) return "off";
  try {
    const r = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(mailFrom())}/sendMail`, {
      method: "POST",
      headers: { Authorization: `Bearer ${await getAppToken()}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        message: {
          subject: "تمت إضافتك إلى أرشيف البريد",
          body: { contentType: "HTML", content: inviteHtml(name, invitedBy) },
          toRecipients: [{ emailAddress: { address: to, name: name || undefined } }],
        },
        saveToSentItems: true,
      }),
    });
    if (r.status === 202) return "sent";
    const j: any = await r.json().catch(() => ({}));
    console.warn("Invitation email not sent:", r.status, j?.error?.code, j?.error?.message);
    return "failed";
  } catch (e) {
    console.error("Invitation email failed:", e);
    return "failed";
  }
};

type SessionUser = { id: number; role: string; name: string | null; email: string; tokenVersion: number; createdById: number | null };
type LogFn = (actor: number | null, action: string, entityType: string, entityId: number | null, ownerId: number | null, details?: Record<string, any>) => any;

export function registerMicrosoft(
  app: Express,
  prisma: PrismaClient,
  opts: {
    authenticate: any;
    canManageUsers: (user: { id: number; role: string }) => Promise<boolean>;
    issueSession: (user: SessionUser) => any;
    getLog: () => LogFn;
  },
) {
  // state -> sign-in in progress (one server process, so memory is enough)
  const pending = new Map<string, { nonce: string; verifier: string; origin: string; until: number }>();
  // ticket -> user id, for the last step in the browser
  const tickets = new Map<string, { userId: number; until: number }>();
  const sweep = () => {
    const now = Date.now();
    for (const [k, v] of pending) if (v.until < now) pending.delete(k);
    for (const [k, v] of tickets) if (v.until < now) tickets.delete(k);
  };

  // The login page asks which buttons to show.
  app.get("/api/auth/options", (_req, res) => {
    res.json({ microsoft: microsoftEnabled(), inviteMail: inviteMailEnabled() });
  });

  // 1. Start: send the browser to Microsoft.
  app.get("/api/auth/microsoft/start", (req, res) => {
    if (!microsoftEnabled()) return res.status(404).json({ error: "الدخول بحساب Microsoft غير مفعل" });
    const c = cfg();
    sweep();
    // Come back to the same address the user opened (normal or :5001), if it is a known one.
    const wanted = String(req.query.origin || "").replace(/\/+$/, "");
    const origin = c.origins.includes(wanted) ? wanted : c.origins[0];
    const state = random();
    const nonce = random();
    const verifier = random(48);
    pending.set(state, { nonce, verifier, origin, until: Date.now() + SIGNIN_MINUTES * 60_000 });
    // Ties the answer to this browser, so nobody can slip their own sign-in into someone else's browser.
    res.setHeader("Set-Cookie",
      `${COOKIE}=${encodeURIComponent(state)}; Path=/api/auth/microsoft; Max-Age=${SIGNIN_MINUTES * 60}; HttpOnly; Secure; SameSite=Lax`);
    const params = new URLSearchParams({
      client_id: c.clientId,
      response_type: "code",
      response_mode: "query",
      redirect_uri: origin + CALLBACK_PATH,
      scope: SCOPES,
      state,
      nonce,
      code_challenge: b64url(crypto.createHash("sha256").update(verifier).digest()),
      code_challenge_method: "S256",
      prompt: "select_account",
    });
    res.redirect(`${LOGIN_HOST}/${encodeURIComponent(c.tenant)}/oauth2/v2.0/authorize?${params}`);
  });

  // 2. Microsoft sends the browser back here.
  app.get(CALLBACK_PATH, async (req, res) => {
    const c = cfg();
    const state = String(req.query.state || "");
    const p = pending.get(state);
    pending.delete(state);
    const back = (p?.origin && c.origins.includes(p.origin)) ? p.origin : c.origins[0] || "";
    const fail = (code: string) => {
      res.setHeader("Set-Cookie", `${COOKIE}=; Path=/api/auth/microsoft; Max-Age=0; HttpOnly; Secure; SameSite=Lax`);
      res.redirect(`${back}/login#ms_error=${code}`);
    };
    try {
      if (!microsoftEnabled()) return fail("off");
      if (req.query.error) {
        console.warn("Microsoft sign-in:", req.query.error, req.query.error_description);
        return fail(req.query.error === "access_denied" ? "denied" : "microsoft");
      }
      if (!p || p.until < Date.now() || readCookie(req.headers.cookie, COOKIE) !== state) return fail("expired");

      const tokenRes = await fetch(`${LOGIN_HOST}/${encodeURIComponent(c.tenant)}/oauth2/v2.0/token`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: c.clientId,
          client_secret: c.secret,
          grant_type: "authorization_code",
          code: String(req.query.code || ""),
          redirect_uri: p.origin + CALLBACK_PATH,
          code_verifier: p.verifier,
          scope: SCOPES,
        }),
      });
      const tok: any = await tokenRes.json().catch(() => ({}));
      if (!tokenRes.ok || !tok.id_token) {
        console.warn("Microsoft token error:", tok.error, tok.error_description);
        return fail("microsoft");
      }
      // The id_token came straight from Microsoft over TLS, so its claims are checked, not its signature.
      const claims = decodeJwtPayload(tok.id_token);
      const ok = claims.aud === c.clientId
        && claims.nonce === p.nonce
        && typeof claims.exp === "number" && claims.exp * 1000 > Date.now()
        && typeof claims.tid === "string"
        && claims.iss === `${LOGIN_HOST}/${claims.tid}/v2.0`
        && (!/^[0-9a-f-]{36}$/i.test(c.tenant) || claims.tid.toLowerCase() === c.tenant.toLowerCase())
        && typeof claims.oid === "string";
      if (!ok) {
        console.warn("Microsoft sign-in: id_token checks failed", { aud: claims.aud, tid: claims.tid, iss: claims.iss });
        return fail("microsoft");
      }

      // Every address Microsoft knows for this person.
      const emails = new Set<string>();
      for (const v of [claims.preferred_username, claims.email, claims.upn]) if (typeof v === "string" && v.includes("@")) emails.add(v.toLowerCase());
      try {
        const me = await fetch(`${GRAPH}/me?$select=mail,userPrincipalName,otherMails`, { headers: { Authorization: `Bearer ${tok.access_token}` } });
        if (me.ok) {
          const m: any = await me.json();
          for (const v of [m.mail, m.userPrincipalName]) if (typeof v === "string" && v.includes("@")) emails.add(v.toLowerCase());
        }
      } catch { /* the id_token addresses are enough */ }

      // Already linked to this Microsoft account? Otherwise match the email once and link it.
      let user = await prisma.user.findFirst({ where: { microsoftId: claims.oid } });
      if (!user && emails.size) {
        user = await prisma.user.findFirst({
          where: { microsoftId: null, OR: [...emails].map(e => ({ email: { equals: e, mode: "insensitive" as const } })) },
        });
      }
      if (!user) {
        console.warn("Microsoft sign-in: no archive account for", [...emails].join(", ") || claims.oid);
        return fail("no_account");
      }
      if (user.role === "ADMIN") return fail("admin");
      if (!user.isActive) return fail("disabled");
      if (!user.microsoftId) {
        user = await prisma.user.update({ where: { id: user.id }, data: { microsoftId: claims.oid } });
        opts.getLog()(user.id, "USER_UPDATE", "user", user.id, user.createdById ?? user.id, { email: user.email, microsoft: "linked" });
      }

      sweep();
      const ticket = random();
      tickets.set(ticket, { userId: user.id, until: Date.now() + TICKET_SECONDS * 1000 });
      res.setHeader("Set-Cookie", `${COOKIE}=; Path=/api/auth/microsoft; Max-Age=0; HttpOnly; Secure; SameSite=Lax`);
      // In the # part, so it never reaches nginx logs or the Referer header.
      res.redirect(`${back}/login#ms_ticket=${ticket}`);
    } catch (e) {
      console.error("Microsoft sign-in failed:", e);
      fail("microsoft");
    }
  });

  // 3. The login page swaps the ticket for a normal session.
  app.post("/api/auth/microsoft/exchange", async (req, res) => {
    const ticket = String(req.body?.ticket || "");
    const t = tickets.get(ticket);
    tickets.delete(ticket);
    if (!t || t.until < Date.now()) return res.status(400).json({ error: "انتهت المهلة، حاول الدخول مرة أخرى" });
    const user = await prisma.user.findUnique({ where: { id: t.userId } });
    if (!user || !user.isActive || user.role === "ADMIN") return res.status(403).json({ error: "هذا الحساب موقوف" });
    opts.getLog()(user.id, "LOGIN", "user", user.id, user.createdById ?? user.id, { email: user.email, microsoft: true });
    const session = opts.issueSession(user);
    session.user.via = "microsoft";
    res.json(session);
  });

  // ---------- company directory search (for adding users) ----------
  // Needs the application permission User.Read.All (admin consent). Without it the archive still works:
  // the email is typed by hand.

  app.get("/api/archive/microsoft/users", opts.authenticate, async (req: any, res: any) => {
    try {
      if (!microsoftEnabled()) return res.status(404).json({ error: "الدخول بحساب Microsoft غير مفعل" });
      if (!(await opts.canManageUsers(req.user))) return res.status(403).json({ error: "غير مسموح" });
      // Letters, digits, spaces, Arabic and the usual email characters only.
      const q = String(req.query.q || "").replace(/[^\p{L}\p{N} @._-]/gu, "").trim().slice(0, 60);
      if (q.length < 2) return res.json([]);
      const search = [`"displayName:${q}"`, `"mail:${q}"`, `"userPrincipalName:${q}"`].join(" OR ");
      const url = `${GRAPH}/users?$search=${encodeURIComponent(search)}&$select=id,displayName,mail,userPrincipalName,jobTitle,department,accountEnabled&$top=15`;
      const r = await fetch(url, { headers: { Authorization: `Bearer ${await getAppToken()}`, ConsistencyLevel: "eventual" } });
      const j: any = await r.json().catch(() => ({}));
      if (r.status === 401 || r.status === 403) {
        console.warn("Directory search not allowed:", j?.error?.code, j?.error?.message);
        return res.status(501).json({ error: "البحث في دليل الشركة غير مسموح بعد (يحتاج صلاحية User.Read.All). اكتب البريد يدويا." });
      }
      if (!r.ok) throw new Error(`graph ${r.status} ${j?.error?.message || ""}`);
      const people = (j.value || [])
        .filter((u: any) => u.accountEnabled !== false)
        .map((u: any) => ({
          name: u.displayName || "",
          email: String(u.mail || u.userPrincipalName || "").toLowerCase(),
          jobTitle: u.jobTitle || u.department || "",
        }))
        .filter((u: any) => u.email.includes("@"));
      res.json(people);
    } catch (e) {
      console.error("Directory search failed:", e);
      res.status(502).json({ error: "تعذر البحث في دليل الشركة. اكتب البريد يدويا." });
    }
  });
}
