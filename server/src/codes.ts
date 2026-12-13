// Coding system (نظام الترميز): organisation data, users' departments, document codes and versions.
// Merged from the former stand-alone IPH Coding System. Same rules as before:
//   - reading reference data: any signed-in user; changing it: main admin only
//   - generating codes / documents: admins and users with at least one department
import crypto from "crypto";
import bcrypt from "bcryptjs";
import type { Express, RequestHandler } from "express";
import { Prisma, type PrismaClient } from "@prisma/client";
import { microsoftEnabled } from "./microsoft";

const MIN_PASSWORD_LENGTH = 6;
const MAX_GENERATE_ATTEMPTS = 5;

// Messages follow the interface language (the client sends X-Lang: ar | en).
const say = (req: any, ar: string, en: string) => (String(req.header?.("X-Lang") || "ar").startsWith("en") ? en : ar);

const isPrismaError = (e: unknown, code: string) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === code;

class ValidationError extends Error {}

// Copy only allowed fields from a request body, coercing numeric fields.
type FieldKind = "string" | "int" | "intOrNull";
const pick = (body: any, spec: Record<string, FieldKind>) => {
  const out: Record<string, any> = {};
  if (!body || typeof body !== "object") return out;
  for (const [key, kind] of Object.entries(spec)) {
    if (!(key in body) || body[key] === undefined) continue;
    const value = body[key];
    if (kind === "string") out[key] = String(value).trim();
    else if (kind === "intOrNull" && (value === null || value === "")) out[key] = null;
    else {
      const n = Number(value);
      if (!Number.isInteger(n)) throw new ValidationError(key);
      out[key] = n;
    }
  }
  return out;
};

const companyFields: Record<string, FieldKind> = { name: "string", shortcut: "string" };
const divisionFields: Record<string, FieldKind> = { name: "string", shortcut: "string", companyId: "int" };
const levelFields: Record<string, FieldKind> = { name: "string", value: "int" };
const documentTypeFields: Record<string, FieldKind> = { name: "string", code: "string", tGroupId: "int", divisionId: "intOrNull" };
const departmentFields: Record<string, FieldKind> = { name: "string", shortcut: "string", divisionId: "int", levelId: "int" };

// Never send password hashes or authenticator secrets.
const publicUserSelect = {
  id: true, name: true, email: true, role: true, isActive: true, createdAt: true, updatedAt: true, departments: true,
} as const;

export function registerCodeRoutes(
  app: Express,
  prisma: PrismaClient,
  authenticate: RequestHandler,
  opts: { log: (userId: number | null, action: string, entityType: string, entityId: number | null, ownerId: number | null, details?: any) => any },
) {
  const requireAdmin: RequestHandler = (req: any, res, next) => {
    if (req.user?.role !== "ADMIN") return res.status(403).json({ error: say(req, "هذه الصفحة لمدير النظام فقط", "Admin access required") });
    next();
  };
  const admin = [authenticate, requireAdmin];

  // Admins, and users who have at least one department, may use the code generator.
  const canCode = async (user: { id: number; role: string }) =>
    user.role === "ADMIN" || (await prisma.department.count({ where: { users: { some: { id: user.id } } } })) > 0;
  const requireCoder: RequestHandler = async (req: any, res, next) => {
    try {
      if (!(await canCode(req.user))) {
        return res.status(403).json({ error: say(req, "هذا الحساب لا يملك صلاحية نظام الترميز", "This account cannot use the coding system") });
      }
      next();
    } catch (e) { next(e); }
  };
  const coder = [authenticate, requireCoder];

  const writeError = (req: any, res: any, e: unknown) => {
    if (e instanceof ValidationError) return res.status(400).json({ error: say(req, `القيمة ${e.message} يجب أن تكون رقما صحيحا`, `${e.message} must be a whole number`) });
    if (isPrismaError(e, "P2002")) return res.status(409).json({ error: say(req, "يوجد عنصر بنفس القيمة", "An item with this value already exists") });
    if (isPrismaError(e, "P2003")) return res.status(400).json({ error: say(req, "لا يمكن: العنصر مرتبط بسجلات أخرى", "Cannot complete: item is linked to other records") });
    if (isPrismaError(e, "P2025")) return res.status(404).json({ error: say(req, "غير موجود", "Not found") });
    return res.status(400).json({ error: say(req, "تعذر الحفظ", "Could not save") });
  };
  const inUse = (req: any, res: any) => res.status(400).json({ error: say(req, "لا يمكن الحذف، العنصر مستخدم", "Cannot delete, item in use") });

  // Simple CRUD for one reference table.
  const crud = (path: string, model: any, fields: Record<string, FieldKind>, read: (req: any) => Promise<any>) => {
    app.get(path, authenticate, async (req, res, next) => { try { res.json(await read(req)); } catch (e) { next(e); } });
    app.post(path, ...admin, async (req, res) => {
      try { res.json(await model.create({ data: pick(req.body, fields) })); } catch (e) { writeError(req, res, e); }
    });
    app.put(`${path}/:id`, ...admin, async (req, res) => {
      try { res.json(await model.update({ where: { id: Number(req.params.id) }, data: pick(req.body, fields) })); } catch (e) { writeError(req, res, e); }
    });
    app.delete(`${path}/:id`, ...admin, async (req, res) => {
      try { await model.delete({ where: { id: Number(req.params.id) } }); res.json({ success: true }); } catch { inUse(req, res); }
    });
  };

  crud("/api/companies", prisma.company, companyFields, () => prisma.company.findMany({ orderBy: { id: "asc" } }));
  crud("/api/divisions", prisma.division, divisionFields, () => prisma.division.findMany({ include: { company: true }, orderBy: { id: "asc" } }));
  crud("/api/levels", prisma.level, levelFields, () => prisma.level.findMany({ orderBy: { value: "asc" } }));
  crud("/api/departments", prisma.department, departmentFields, () =>
    prisma.department.findMany({ include: { division: true, level: true }, orderBy: { id: "asc" } }));

  app.get("/api/tgroups", authenticate, async (_req, res, next) => {
    try { res.json(await prisma.tGroup.findMany({ orderBy: { value: "asc" } })); } catch (e) { next(e); }
  });

  // Division IDs whose document types a (non-admin) user may use.
  const allowedDivisionIds = async (userId: number) => {
    const user = await prisma.user.findUnique({ where: { id: userId }, include: { departments: true } });
    return user ? user.departments.map(d => d.divisionId) : [];
  };

  app.get("/api/document-types", ...coder, async (req: any, res: any, next: any) => {
    try {
      let where: any = {};
      if (req.user.role !== "ADMIN") {
        const divisionIds = await allowedDivisionIds(req.user.id);
        where = divisionIds.length > 0 ? { OR: [{ divisionId: null }, { divisionId: { in: divisionIds } }] } : { divisionId: -1 };
      }
      res.json(await prisma.documentType.findMany({ where, include: { tGroup: true, division: true }, orderBy: { id: "asc" } }));
    } catch (e) { next(e); }
  });
  app.post("/api/document-types", ...admin, async (req, res) => {
    try { res.json(await prisma.documentType.create({ data: pick(req.body, documentTypeFields) as any })); } catch (e) { writeError(req, res, e); }
  });
  app.put("/api/document-types/:id", ...admin, async (req, res) => {
    try { res.json(await prisma.documentType.update({ where: { id: Number(req.params.id) }, data: pick(req.body, documentTypeFields) })); } catch (e) { writeError(req, res, e); }
  });
  app.delete("/api/document-types/:id", ...admin, async (req, res) => {
    try { await prisma.documentType.delete({ where: { id: Number(req.params.id) } }); res.json({ success: true }); } catch { inUse(req, res); }
  });

  // ---------- users (coding system view: role + departments) ----------
  app.get("/api/users", ...admin, async (_req, res, next) => {
    try { res.json(await prisma.user.findMany({ select: publicUserSelect, orderBy: { id: "asc" } })); } catch (e) { next(e); }
  });
  app.get("/api/users/me", authenticate, async (req: any, res: any, next: any) => {
    try {
      const me = await prisma.user.findUnique({ where: { id: req.user.id }, select: publicUserSelect });
      const publishT = req.user.role === "ADMIN"
        ? await prisma.tGroup.findMany({ select: { id: true } })
        : await prisma.tGroup.findMany({ where: { publishers: { some: { id: req.user.id } } }, select: { id: true } });
      res.json({ ...me, canCode: await canCode(req.user), publishTGroupIds: publishT.map(t => t.id) });
    } catch (e) { next(e); }
  });

  // Only admins create accounts here. With Microsoft sign-in on, non-admins sign in with their company account
  // and get an unknown random password, exactly like accounts created in the archive.
  app.post("/api/auth/register", ...admin, async (req: any, res: any) => {
    try {
      const { email, password, name, departmentIds, role } = req.body || {};
      if (!email || typeof email !== "string" || !email.trim()) return res.status(400).json({ error: say(req, "البريد الإلكتروني مطلوب", "Email is required") });
      if (role !== undefined && role !== "USER" && role !== "ADMIN") return res.status(400).json({ error: say(req, "دور غير صحيح", "Invalid role") });
      const finalRole = role === "ADMIN" ? "ADMIN" : "USER";
      const usesMicrosoft = microsoftEnabled() && finalRole !== "ADMIN";
      const pass = usesMicrosoft && !password ? crypto.randomBytes(32).toString("base64") : String(password || "");
      if (pass.length < MIN_PASSWORD_LENGTH) {
        return res.status(400).json({ error: say(req, `كلمة المرور ${MIN_PASSWORD_LENGTH} أحرف على الأقل`, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`) });
      }
      const normalized = email.trim().toLowerCase();
      if (await prisma.user.findFirst({ where: { email: { equals: normalized, mode: "insensitive" } } })) {
        return res.status(409).json({ error: say(req, "يوجد مستخدم بهذا البريد", "A user with this email already exists") });
      }
      const ids = Array.isArray(departmentIds) ? departmentIds.map(Number).filter(Number.isInteger) : [];
      const user = await prisma.user.create({
        data: {
          email: normalized,
          name: typeof name === "string" && name.trim() ? name.trim() : null,
          password: await bcrypt.hash(pass, 10),
          role: finalRole,
          createdById: req.user.id,
          departments: { connect: ids.map(id => ({ id })) },
        },
      });
      await opts.log(req.user.id, "USER_CREATE", "user", user.id, req.user.id, { email: user.email, role: user.role, departments: ids.length, from: "coding" });
      res.json({ message: "ok", userId: user.id });
    } catch (error) {
      if (isPrismaError(error, "P2002")) return res.status(409).json({ error: say(req, "يوجد مستخدم بهذا البريد", "A user with this email already exists") });
      res.status(400).json({ error: say(req, "تعذر إنشاء المستخدم", "Registration failed") });
    }
  });

  app.put("/api/users/:id", ...admin, async (req: any, res: any) => {
    try {
      const id = Number(req.params.id);
      const { email, name, role, password, departmentIds } = req.body || {};
      const target = await prisma.user.findUnique({ where: { id } });
      if (!target) return res.status(404).json({ error: say(req, "المستخدم غير موجود", "User not found") });
      const data: any = {};
      const changes: Record<string, any> = {};

      if (email !== undefined) {
        const e = String(email).trim().toLowerCase();
        if (!e) return res.status(400).json({ error: say(req, "البريد الإلكتروني مطلوب", "Email is required") });
        if (e !== target.email.toLowerCase()) {
          data.email = e;
          data.microsoftId = null; // the next Microsoft sign-in links the new address
          changes.email = e;
        }
      }
      if (name !== undefined) data.name = String(name ?? "").trim() || null;
      if (role !== undefined) {
        if (role !== "USER" && role !== "ADMIN") return res.status(400).json({ error: say(req, "دور غير صحيح", "Invalid role") });
        if (id === req.user.id && role !== "ADMIN") return res.status(400).json({ error: say(req, "لا يمكنك إزالة صلاحية المدير عن نفسك", "You cannot remove your own admin role") });
        if (role !== target.role) changes.role = role;
        data.role = role;
      }
      if (password) {
        if (String(password).length < MIN_PASSWORD_LENGTH) {
          return res.status(400).json({ error: say(req, `كلمة المرور ${MIN_PASSWORD_LENGTH} أحرف على الأقل`, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`) });
        }
        data.password = await bcrypt.hash(String(password), 10);
        changes.password = "changed";
      }
      if (Array.isArray(departmentIds)) {
        data.departments = { set: departmentIds.map(Number).filter(Number.isInteger).map((d: number) => ({ id: d })) };
      }
      // New password, email or role: the person's open sessions end.
      if (changes.password || changes.email || changes.role) data.tokenVersion = { increment: 1 };

      const user = await prisma.user.update({ where: { id }, data, select: publicUserSelect });
      await opts.log(req.user.id, "USER_UPDATE", "user", id, target.createdById ?? req.user.id, { email: user.email, ...changes, from: "coding" });
      res.json(user);
    } catch (e) {
      if (isPrismaError(e, "P2002")) return res.status(409).json({ error: say(req, "يوجد مستخدم بهذا البريد", "A user with this email already exists") });
      res.status(400).json({ error: say(req, "تعذر الحفظ", "Failed to update") });
    }
  });

  app.delete("/api/users/:id", ...admin, async (req: any, res: any) => {
    const id = Number(req.params.id);
    if (id === req.user.id) return res.status(400).json({ error: say(req, "لا يمكنك حذف حسابك", "You cannot delete your own account") });
    try {
      const target = await prisma.user.delete({ where: { id } });
      await opts.log(req.user.id, "USER_DELETE", "user", id, target.createdById ?? req.user.id, { email: target.email, from: "coding" });
      res.json({ success: true });
    } catch {
      res.status(400).json({ error: say(req, "لا يمكن حذف هذا المستخدم لأنه مرتبط بمستندات أو بالأرشيف. أوقف حسابه بدلا من ذلك", "This user is linked to documents or the archive and cannot be deleted. Disable the account instead.") });
    }
  });

  // ---------- code generation ----------
  class CodeError extends Error {
    constructor(public status: number, public ar: string, public en: string) { super(en); }
  }
  const sendCodeError = (req: any, res: any, e: unknown, ar: string, en: string) => {
    if (e instanceof CodeError) return res.status(e.status).json({ error: say(req, e.ar, e.en) });
    console.error(e);
    res.status(500).json({ error: say(req, ar, en) });
  };

  // The main admin publishes every T level; others only the levels ticked for them in User management.
  // A code of any other T level is requested and only generated once approved.
  const mayPublish = async (user: { id: number; role: string }, tGroupId: number) =>
    user.role === "ADMIN" || (await prisma.tGroup.count({ where: { id: tGroupId, publishers: { some: { id: user.id } } } })) > 0;
  // Who may approve a request. Today only the main admin; approvers per T level can be added here later.
  const canApprove = (user: { role: string }, _request: { tGroupId: number }) => user.role === "ADMIN";

  // Checks that the person may make a code of this type for this department.
  const codeContext = async (userId: number, role: string, departmentId: number, documentTypeId: number) => {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { departments: { where: { id: departmentId }, include: { division: { include: { company: true } }, level: true } } },
    });
    if (!user || user.departments.length === 0) throw new CodeError(403, "أنت غير مسجل في هذه الإدارة", "You are not assigned to this department");
    const docType = await prisma.documentType.findUnique({ where: { id: documentTypeId } });
    if (!docType) throw new CodeError(404, "نوع المستند غير موجود", "Document type not found");
    if (role !== "ADMIN" && docType.divisionId !== null && !(await allowedDivisionIds(userId)).includes(docType.divisionId)) {
      throw new CodeError(403, "نوع المستند هذا غير متاح لإداراتك", "This document type is not available for your divisions");
    }
    return { department: user.departments[0], docType };
  };
  type CodeContext = Awaited<ReturnType<typeof codeContext>>;

  const nextCode = async ({ department, docType }: CodeContext, attempt: number) => {
    const year = new Date().getFullYear().toString().slice(-2);
    const lastDoc = await prisma.document.findFirst({
      where: { departmentId: department.id, documentTypeId: docType.id, year },
      orderBy: { sequence: "desc" },
    });
    const sequence = (lastDoc ? lastDoc.sequence + 1 : 1) + attempt;
    const division = department.division;
    const code = `L${department.level.value}-${division.company.shortcut}-${docType.code}-${division.shortcut}-${department.shortcut}-${year}-${sequence.toString().padStart(4, "0")}-1.0`;
    return { code, sequence, year };
  };

  const createCode = async (ctx: CodeContext, title: string, creatorId: number) => {
    const { department, docType } = ctx;
    // Two people generating at the same moment can pick the same number; the code is unique, so retry.
    for (let attempt = 0; attempt < MAX_GENERATE_ATTEMPTS; attempt++) {
      const { code, sequence, year } = await nextCode(ctx, attempt);
      try {
        return await prisma.document.create({
          data: {
            code, title, levelId: department.levelId, companyId: department.division.companyId, documentTypeId: docType.id,
            divisionId: department.divisionId, departmentId: department.id, year, sequence, versionMajor: 1, versionMinor: 0, creatorId,
          },
        });
      } catch (e) {
        if (isPrismaError(e, "P2002")) continue;
        throw e;
      }
    }
    throw new CodeError(409, "تعذر حجز رقم فريد، حاول مرة أخرى", "Could not reserve a unique code, please try again");
  };

  // New version of a document (only from its latest version).
  const bumpDocument = async (doc: { id: number; code: string; title: string; levelId: number; companyId: number; documentTypeId: number; divisionId: number; departmentId: number; year: string; sequence: number; versionMajor: number; versionMinor: number; creatorId: number }, type: "major" | "minor") => {
    const latest = await prisma.document.findFirst({
      where: { departmentId: doc.departmentId, documentTypeId: doc.documentTypeId, year: doc.year, sequence: doc.sequence },
      orderBy: [{ versionMajor: "desc" }, { versionMinor: "desc" }],
    });
    if (latest && (latest.versionMajor > doc.versionMajor || (latest.versionMajor === doc.versionMajor && latest.versionMinor > doc.versionMinor))) {
      throw new CodeError(409,
        `يوجد إصدار أحدث (${latest.versionMajor}.${latest.versionMinor}): ${latest.code}. أنشئ الإصدار الجديد منه.`,
        `A newer version (${latest.versionMajor}.${latest.versionMinor}) already exists: ${latest.code}. Create the new version from that one.`);
    }
    const newMajor = type === "major" ? doc.versionMajor + 1 : doc.versionMajor;
    const newMinor = type === "major" ? 0 : doc.versionMinor + 1;
    const parts = doc.code.split("-");
    parts[parts.length - 1] = `${newMajor}.${newMinor}`;
    try {
      return await prisma.document.create({
        data: {
          code: parts.join("-"), title: doc.title, levelId: doc.levelId, companyId: doc.companyId, documentTypeId: doc.documentTypeId,
          divisionId: doc.divisionId, departmentId: doc.departmentId, year: doc.year, sequence: doc.sequence,
          versionMajor: newMajor, versionMinor: newMinor, creatorId: doc.creatorId,
        },
      });
    } catch (e) {
      if (isPrismaError(e, "P2002")) throw new CodeError(409, "رمز هذا الإصدار موجود من قبل", "That version code already exists");
      throw e;
    }
  };

  app.post("/api/generate-code", ...coder, async (req: any, res: any) => {
    try {
      const { documentTypeId, preview, departmentId } = req.body || {};
      const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
      if (!departmentId) return res.status(400).json({ error: say(req, "اختر الإدارة", "departmentId is required") });
      if (!preview && !title) return res.status(400).json({ error: say(req, "العنوان مطلوب", "Title is required") });
      const ctx = await codeContext(req.user.id, req.user.role, Number(departmentId), Number(documentTypeId));
      const needsApproval = !(await mayPublish(req.user, ctx.docType.tGroupId));
      if (preview) return res.json({ previewCode: (await nextCode(ctx, 0)).code, needsApproval });
      if (needsApproval) throw new CodeError(403, "هذا المستوى يحتاج إلى اعتماد: أرسل طلبا بدلا من ذلك", "This T level needs approval: send a request instead");
      res.json({ document: await createCode(ctx, title, req.user.id) });
    } catch (e) { sendCodeError(req, res, e, "تعذر إنشاء الرمز", "Failed to generate code"); }
  });

  // ---------- approval requests ----------
  const requestInclude = {
    documentType: { select: { id: true, name: true, code: true } },
    tGroup: { select: { id: true, name: true, value: true } },
    department: { select: { id: true, name: true, shortcut: true } },
    requestedBy: { select: { id: true, name: true, email: true } },
    decidedBy: { select: { id: true, name: true, email: true } },
    document: { select: { id: true, code: true, title: true, archiveRecordId: true } },
    sourceDocument: { select: { id: true, code: true } },
  } as const;
  const noteOf = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 500) : null);

  app.post("/api/code-requests", ...coder, async (req: any, res: any) => {
    try {
      const { documentTypeId, departmentId } = req.body || {};
      const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
      if (!departmentId) return res.status(400).json({ error: say(req, "اختر الإدارة", "departmentId is required") });
      if (!title) return res.status(400).json({ error: say(req, "العنوان مطلوب", "Title is required") });
      const ctx = await codeContext(req.user.id, req.user.role, Number(departmentId), Number(documentTypeId));
      if (await mayPublish(req.user, ctx.docType.tGroupId)) {
        throw new CodeError(400, "يمكنك إنشاء هذا الرمز مباشرة دون طلب", "You can generate this code directly, no request needed");
      }
      const request = await prisma.codeRequest.create({
        data: {
          kind: "NEW", title, note: noteOf(req.body?.note), documentTypeId: ctx.docType.id, tGroupId: ctx.docType.tGroupId,
          departmentId: ctx.department.id, requestedById: req.user.id,
        },
        include: requestInclude,
      });
      await opts.log(req.user.id, "CODE_REQUEST", "codeRequest", request.id, null, { title, type: request.documentType.name, t: `T${request.tGroup.value}` });
      res.json(request);
    } catch (e) { sendCodeError(req, res, e, "تعذر إرسال الطلب", "Could not send the request"); }
  });

  app.post("/api/documents/:id/bump-version", ...coder, async (req: any, res: any) => {
    try {
      const { type } = req.body || {};
      if (type !== "major" && type !== "minor") return res.status(400).json({ error: "type must be 'major' or 'minor'" });
      const doc = await prisma.document.findUnique({ where: { id: Number(req.params.id) }, include: { documentType: true } });
      if (!doc) return res.status(404).json({ error: say(req, "غير موجود", "Not found") });
      if (req.user.role !== "ADMIN" && doc.creatorId !== req.user.id) {
        return res.status(403).json({ error: say(req, "يمكنك إنشاء إصدارات لمستنداتك فقط", "You can only create new versions of your own documents") });
      }
      if (!(await mayPublish(req.user, doc.documentType.tGroupId))) {
        // Not this person's T level: the new version waits for approval.
        if (await prisma.codeRequest.count({ where: { sourceDocumentId: doc.id, status: "PENDING" } })) {
          throw new CodeError(409, "يوجد طلب إصدار جديد لهذا المستند بانتظار الاعتماد", "A new-version request for this document is already waiting for approval");
        }
        const request = await prisma.codeRequest.create({
          data: {
            kind: type === "major" ? "MAJOR" : "MINOR", title: doc.title, documentTypeId: doc.documentTypeId, tGroupId: doc.documentType.tGroupId,
            departmentId: doc.departmentId, sourceDocumentId: doc.id, requestedById: req.user.id,
          },
          include: requestInclude,
        });
        await opts.log(req.user.id, "CODE_REQUEST", "codeRequest", request.id, null, { title: doc.title, from: doc.code, kind: request.kind, t: `T${request.tGroup.value}` });
        return res.status(202).json({ pending: true, request });
      }
      res.json(await bumpDocument(doc, type));
    } catch (e) { sendCodeError(req, res, e, "تعذر إنشاء الإصدار", "Failed to update version"); }
  });

  // scope=review: every request (the approver's list); otherwise the person's own requests.
  app.get("/api/code-requests", authenticate, async (req: any, res: any, next: any) => {
    try {
      const review = req.query.scope === "review" && canApprove(req.user, { tGroupId: 0 });
      res.json(await prisma.codeRequest.findMany({
        where: review ? {} : { requestedById: req.user.id },
        include: requestInclude,
        orderBy: { createdAt: "desc" },
        take: 500,
      }));
    } catch (e) { next(e); }
  });

  app.get("/api/code-requests/count", authenticate, async (req: any, res: any, next: any) => {
    try {
      res.json({
        review: canApprove(req.user, { tGroupId: 0 }) ? await prisma.codeRequest.count({ where: { status: "PENDING" } }) : 0,
        mine: await prisma.codeRequest.count({ where: { requestedById: req.user.id, status: "PENDING" } }),
      });
    } catch (e) { next(e); }
  });

  const loadRequest = async (id: number) => {
    const request = await prisma.codeRequest.findUnique({ where: { id }, include: { requestedBy: true } });
    if (!request) throw new CodeError(404, "الطلب غير موجود", "Request not found");
    return request;
  };
  const decided = () => new CodeError(409, "تم البت في هذا الطلب من قبل", "This request was already decided");

  app.post("/api/code-requests/:id/approve", authenticate, async (req: any, res: any) => {
    try {
      const request = await loadRequest(Number(req.params.id));
      if (!canApprove(req.user, request)) throw new CodeError(403, "ليس لديك صلاحية الاعتماد", "You cannot approve requests");
      // Claim the request first, so two approvers can't both generate a code.
      const claimed = await prisma.codeRequest.updateMany({
        where: { id: request.id, status: "PENDING" },
        data: { status: "APPROVED", decidedById: req.user.id, decidedAt: new Date() },
      });
      if (!claimed.count) throw decided();
      let document;
      try {
        if (request.kind === "NEW") {
          const ctx = await codeContext(request.requestedById, request.requestedBy.role, request.departmentId, request.documentTypeId);
          document = await createCode(ctx, request.title, request.requestedById);
        } else {
          const source = request.sourceDocumentId ? await prisma.document.findUnique({ where: { id: request.sourceDocumentId } }) : null;
          if (!source) throw new CodeError(404, "المستند الأصلي غير موجود", "The original document no longer exists");
          document = await bumpDocument(source, request.kind === "MAJOR" ? "major" : "minor");
        }
      } catch (e) {
        await prisma.codeRequest.update({ where: { id: request.id }, data: { status: "PENDING", decidedById: null, decidedAt: null } });
        throw e;
      }
      const updated = await prisma.codeRequest.update({ where: { id: request.id }, data: { documentId: document.id }, include: requestInclude });
      await opts.log(req.user.id, "CODE_APPROVE", "codeRequest", request.id, null, { title: request.title, code: document.code, requestedBy: request.requestedBy.email });
      res.json(updated);
    } catch (e) { sendCodeError(req, res, e, "تعذر اعتماد الطلب", "Could not approve the request"); }
  });

  app.post("/api/code-requests/:id/reject", authenticate, async (req: any, res: any) => {
    try {
      const request = await loadRequest(Number(req.params.id));
      if (!canApprove(req.user, request)) throw new CodeError(403, "ليس لديك صلاحية الاعتماد", "You cannot approve requests");
      const reason = noteOf(req.body?.reason);
      const done = await prisma.codeRequest.updateMany({
        where: { id: request.id, status: "PENDING" },
        data: { status: "REJECTED", decidedById: req.user.id, decidedAt: new Date(), reason },
      });
      if (!done.count) throw decided();
      await opts.log(req.user.id, "CODE_REJECT", "codeRequest", request.id, null, { title: request.title, reason, requestedBy: request.requestedBy.email });
      res.json(await prisma.codeRequest.findUnique({ where: { id: request.id }, include: requestInclude }));
    } catch (e) { sendCodeError(req, res, e, "تعذر رفض الطلب", "Could not reject the request"); }
  });

  // The person who asked can withdraw a request that is still waiting.
  app.post("/api/code-requests/:id/cancel", authenticate, async (req: any, res: any) => {
    try {
      const request = await loadRequest(Number(req.params.id));
      if (request.requestedById !== req.user.id) throw new CodeError(403, "يمكنك سحب طلباتك فقط", "You can only withdraw your own requests");
      const done = await prisma.codeRequest.updateMany({ where: { id: request.id, status: "PENDING" }, data: { status: "CANCELLED", decidedAt: new Date() } });
      if (!done.count) throw decided();
      await opts.log(req.user.id, "CODE_REQUEST_CANCEL", "codeRequest", request.id, null, { title: request.title });
      res.json({ success: true });
    } catch (e) { sendCodeError(req, res, e, "تعذر سحب الطلب", "Could not withdraw the request"); }
  });

  app.get("/api/documents", ...coder, async (req: any, res: any, next: any) => {
    try {
      res.json(await prisma.document.findMany({
        where: req.user.role === "ADMIN" ? {} : { creatorId: req.user.id },
        include: { creator: { select: { id: true, name: true, email: true } }, documentType: true, department: true },
        orderBy: { createdAt: "desc" },
      }));
    } catch (e) { next(e); }
  });

  app.delete("/api/documents/:id", ...coder, async (req: any, res: any) => {
    try {
      if (req.user.role !== "ADMIN") {
        const doc = await prisma.document.findUnique({ where: { id: Number(req.params.id) } });
        if (doc?.creatorId !== req.user.id) return res.status(403).json({ error: say(req, "غير مسموح", "Unauthorized") });
      }
      await prisma.document.delete({ where: { id: Number(req.params.id) } });
      res.json({ success: true });
    } catch { res.status(400).json({ error: say(req, "تعذر الحذف", "Failed to delete") }); }
  });

  // Admins may change code and title; a document's owner may change only its title.
  app.put("/api/documents/:id", ...coder, async (req: any, res: any) => {
    try {
      const id = Number(req.params.id);
      const existing = await prisma.document.findUnique({ where: { id } });
      if (!existing) return res.status(404).json({ error: say(req, "غير موجود", "Not found") });
      const isAdmin = req.user.role === "ADMIN";
      if (!isAdmin && existing.creatorId !== req.user.id) return res.status(403).json({ error: say(req, "غير مسموح", "Unauthorized") });
      const data: { code?: string; title?: string } = {};
      if (typeof req.body?.title === "string") {
        if (!req.body.title.trim()) return res.status(400).json({ error: say(req, "العنوان لا يمكن أن يكون فارغا", "Title cannot be empty") });
        data.title = req.body.title.trim();
      }
      if (req.body?.code !== undefined) {
        if (!isAdmin) return res.status(403).json({ error: say(req, "تغيير الرمز للمدير فقط", "Only admins can change a document code") });
        if (typeof req.body.code !== "string" || !req.body.code.trim()) return res.status(400).json({ error: say(req, "الرمز لا يمكن أن يكون فارغا", "Code cannot be empty") });
        data.code = req.body.code.trim();
      }
      res.json(await prisma.document.update({ where: { id }, data }));
    } catch (e) {
      if (isPrismaError(e, "P2002")) return res.status(409).json({ error: say(req, "مستند آخر يستخدم هذا الرمز", "Another document already uses this code") });
      res.status(400).json({ error: say(req, "تعذر الحفظ", "Failed to update") });
    }
  });

  return { canCode };
}
