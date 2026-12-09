// Archive (أرشيف البريد): folders, records, files, owners, users and the action log.
import type { Express, RequestHandler } from "express";
import { PrismaClient, Prisma, MailType } from "@prisma/client";
import bcrypt from "bcryptjs";
import multer from "multer";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import ExcelJS from "exceljs";
import { cleanQuery, fileQuery, startTextIndexer } from "./textindex";
import { inviteText, microsoftEnabled, sendInvite } from "./microsoft";

const MIN_PASSWORD_LENGTH = 6;
const MAX_FILE_MB = 20;
const MAX_FILES_PER_UPLOAD = 10;
export const UPLOAD_ROOT = path.resolve(process.env.UPLOAD_DIR || path.join(__dirname, "..", "uploads"));

const ALLOWED_FILES: Record<string, string[]> = {
  ".pdf": ["application/pdf"],
  ".jpg": ["image/jpeg"],
  ".jpeg": ["image/jpeg"],
  ".png": ["image/png"],
  ".webp": ["image/webp"],
  ".gif": ["image/gif"],
  ".doc": ["application/msword"],
  ".docx": ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  ".xls": ["application/vnd.ms-excel"],
  ".xlsx": ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
};
// Browsers sometimes send a generic type for Office files.
const GENERIC_TYPES = ["application/octet-stream", "application/zip", "application/x-zip-compressed"];

type SessionUser = { id: number; role: string };
type Perms = { view: boolean; add: boolean; edit: boolean; delete: boolean; manage: boolean };
const NONE: Perms = { view: false, add: false, edit: false, delete: false, manage: false };
const ALL: Perms = { view: true, add: true, edit: true, delete: true, manage: true };

class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

// Multer reads file names as latin1; convert so Arabic names are kept.
const fixFileName = (name: string) => {
  try {
    const utf8 = Buffer.from(name, "latin1").toString("utf8");
    return utf8.includes("�") ? name : utf8;
  } catch { return name; }
};

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const now = new Date();
    const sub = path.join(String(now.getFullYear()), String(now.getMonth() + 1).padStart(2, "0"));
    const dir = path.join(UPLOAD_ROOT, sub);
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(fixFileName(file.originalname)).toLowerCase();
    cb(null, crypto.randomBytes(16).toString("hex") + ext);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_FILE_MB * 1024 * 1024, files: MAX_FILES_PER_UPLOAD },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(fixFileName(file.originalname)).toLowerCase();
    const types = ALLOWED_FILES[ext];
    if (types && (types.includes(file.mimetype) || GENERIC_TYPES.includes(file.mimetype))) return cb(null, true);
    cb(new HttpError(400, `نوع الملف غير مسموح: ${fixFileName(file.originalname)}`));
  },
});

// Run multer and turn its errors into clear messages.
const receiveFiles: RequestHandler = (req, res, next) => {
  upload.array("files", MAX_FILES_PER_UPLOAD)(req, res, (err: any) => {
    if (!err) return next();
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
    if (err?.code === "LIMIT_FILE_SIZE") return res.status(400).json({ error: `حجم الملف أكبر من ${MAX_FILE_MB} ميغابايت` });
    if (err?.code === "LIMIT_FILE_COUNT") return res.status(400).json({ error: `الحد الأقصى ${MAX_FILES_PER_UPLOAD} ملفات في المرة الواحدة` });
    return res.status(400).json({ error: "فشل رفع الملفات" });
  });
};

const removeUploaded = (files: Express.Multer.File[] | undefined) => {
  for (const f of files || []) fs.promises.unlink(f.path).catch(() => {});
};

const storedNameOf = (f: Express.Multer.File) => path.relative(UPLOAD_ROOT, f.path).split(path.sep).join("/");

export function registerArchiveRoutes(app: Express, prisma: PrismaClient, authenticate: RequestHandler) {
  // Reads text from PDF / Word files in the background so the search can look inside them.
  const indexer = startTextIndexer(prisma, UPLOAD_ROOT);

  // ---------- helpers ----------
  const log = (
    actor: number | null, action: string, entityType: string, entityId: number | null,
    ownerId: number | null, details?: Record<string, any>
  ) =>
    prisma.archiveLog.create({
      data: { userId: actor, action, entityType, entityId, ownerId, details: details ?? undefined },
    }).catch(e => console.error("archive log failed", e));

  // Loads all folders once and answers permission questions for one user.
  const accessFor = async (user: SessionUser) => {
    const folders = await prisma.archiveFolder.findMany({ where: { deletedAt: null } });
    const byId = new Map(folders.map(f => [f.id, f]));
    const grants = user.role === "ADMIN" ? [] : await prisma.folderPermission.findMany({ where: { userId: user.id } });
    const grantByFolder = new Map(grants.map(g => [g.folderId, g]));

    const perms = (folderId: number): Perms => {
      const folder = byId.get(folderId);
      if (!folder) return NONE;
      if (user.role === "ADMIN" || folder.ownerId === user.id) return ALL;
      const p = { ...NONE };
      // Permission on a folder also applies to all its subfolders.
      for (let f: typeof folder | undefined = folder; f; f = f.parentId ? byId.get(f.parentId) : undefined) {
        const g = grantByFolder.get(f.id);
        if (g) {
          p.view ||= g.canView || g.canAdd || g.canEdit || g.canDelete;
          p.add ||= g.canAdd;
          p.edit ||= g.canEdit;
          p.delete ||= g.canDelete;
        }
      }
      return p;
    };
    const descendants = (folderId: number): number[] => {
      const out: number[] = [];
      const stack = [folderId];
      while (stack.length) {
        const id = stack.pop()!;
        out.push(id);
        for (const f of folders) if (f.parentId === id) stack.push(f.id);
      }
      return out;
    };
    const visibleIds = () => folders.filter(f => perms(f.id).view).map(f => f.id);
    return { folders, byId, perms, descendants, visibleIds };
  };

  const ensure = (ok: boolean, message = "ليس لديك صلاحية لهذا الإجراء") => {
    if (!ok) throw new HttpError(403, message);
  };

  const isOwnerOfAnything = async (userId: number) =>
    (await prisma.archiveFolder.count({ where: { ownerId: userId, deletedAt: null } })) > 0;

  // Wraps a handler: turns HttpError / Prisma errors into JSON responses.
  const handle = (fn: (req: any, res: any) => Promise<any>): RequestHandler => async (req: any, res: any) => {
    try {
      await fn(req, res);
    } catch (e: any) {
      removeUploaded(req.files);
      if (e instanceof HttpError) return res.status(e.status).json({ error: e.message });
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
        return res.status(409).json({ error: "القيمة مستخدمة من قبل" });
      }
      console.error(e);
      res.status(500).json({ error: "حدث خطأ في الخادم" });
    }
  };

  const text = (v: any, field: string, required: boolean, max = 1000) => {
    const s = typeof v === "string" ? v.trim() : v == null ? "" : String(v).trim();
    if (required && !s) throw new HttpError(400, `الحقل مطلوب: ${field}`);
    if (s.length > max) throw new HttpError(400, `الحقل طويل جدا: ${field}`);
    return s || null;
  };

  const R = "/api/archive";

  // ---------- me ----------
  app.get(`${R}/me`, authenticate, handle(async (req, res) => {
    const user: SessionUser = req.user;
    res.json({
      isAdmin: user.role === "ADMIN",
      isOwner: user.role === "ADMIN" || (await isOwnerOfAnything(user.id)),
    });
  }));

  // ---------- folders ----------
  app.get(`${R}/folders`, authenticate, handle(async (req, res) => {
    const user: SessionUser = req.user;
    const acc = await accessFor(user);
    const visible = new Set(acc.visibleIds());
    const owners = await prisma.user.findMany({
      where: { id: { in: [...new Set(acc.folders.map(f => f.ownerId))] } },
      select: { id: true, name: true, email: true },
    });
    const ownerById = new Map(owners.map(o => [o.id, o]));
    const counts = await prisma.archiveRecord.groupBy({
      by: ["folderId"], where: { deletedAt: null, folderId: { in: [...visible] } }, _count: true,
    });
    const countBy = new Map(counts.map(c => [c.folderId, c._count]));
    res.json(acc.folders.filter(f => visible.has(f.id)).map(f => ({
      id: f.id,
      name: f.name,
      // If the parent is not visible, show the folder at the top level.
      parentId: f.parentId && visible.has(f.parentId) ? f.parentId : null,
      owner: ownerById.get(f.ownerId) || null,
      recordCount: countBy.get(f.id) || 0,
      perms: acc.perms(f.id),
    })).sort((a, b) => a.name.localeCompare(b.name, "ar")));
  }));

  app.post(`${R}/folders`, authenticate, handle(async (req, res) => {
    const user: SessionUser = req.user;
    const name = text(req.body?.name, "اسم المجلد", true, 200)!;
    const parentId = req.body?.parentId ? Number(req.body.parentId) : null;
    let ownerId: number;

    if (parentId === null) {
      // Main folder: main admin only, with an owner.
      ensure(user.role === "ADMIN", "فقط مدير النظام يمكنه إنشاء مجلد رئيسي");
      ownerId = Number(req.body?.ownerId);
      const owner = await prisma.user.findUnique({ where: { id: ownerId } });
      if (!owner) throw new HttpError(400, "اختر مالك المجلد");
    } else {
      const acc = await accessFor(user);
      const parent = acc.byId.get(parentId);
      if (!parent) throw new HttpError(404, "المجلد غير موجود");
      ensure(acc.perms(parentId).manage, "فقط مالك المجلد يمكنه إنشاء مجلدات فرعية");
      ownerId = parent.ownerId;
    }

    const folder = await prisma.archiveFolder.create({ data: { name, parentId, ownerId, createdById: user.id } });
    await log(user.id, "FOLDER_CREATE", "folder", folder.id, ownerId, { name, parentId });
    res.json(folder);
  }));

  app.put(`${R}/folders/:id`, authenticate, handle(async (req, res) => {
    const user: SessionUser = req.user;
    const id = Number(req.params.id);
    const acc = await accessFor(user);
    const folder = acc.byId.get(id);
    if (!folder) throw new HttpError(404, "المجلد غير موجود");
    ensure(acc.perms(id).manage);

    if (req.body?.name !== undefined) {
      const name = text(req.body.name, "اسم المجلد", true, 200)!;
      if (name !== folder.name) {
        await prisma.archiveFolder.update({ where: { id }, data: { name } });
        await log(user.id, "FOLDER_RENAME", "folder", id, folder.ownerId, { from: folder.name, to: name });
      }
    }
    // Changing the owner of a main folder (main admin only) moves the whole tree.
    if (req.body?.ownerId !== undefined && Number(req.body.ownerId) !== folder.ownerId) {
      ensure(user.role === "ADMIN" && folder.parentId === null, "فقط مدير النظام يمكنه تغيير مالك المجلد الرئيسي");
      const newOwnerId = Number(req.body.ownerId);
      const owner = await prisma.user.findUnique({ where: { id: newOwnerId } });
      if (!owner) throw new HttpError(400, "المالك غير موجود");
      await prisma.archiveFolder.updateMany({ where: { id: { in: acc.descendants(id) } }, data: { ownerId: newOwnerId } });
      await log(user.id, "FOLDER_OWNER_CHANGE", "folder", id, newOwnerId, { from: folder.ownerId, to: newOwnerId });
    }
    res.json({ success: true });
  }));

  app.delete(`${R}/folders/:id`, authenticate, handle(async (req, res) => {
    const user: SessionUser = req.user;
    const id = Number(req.params.id);
    const acc = await accessFor(user);
    const folder = acc.byId.get(id);
    if (!folder) throw new HttpError(404, "المجلد غير موجود");
    ensure(acc.perms(id).manage);
    if (folder.parentId === null) ensure(user.role === "ADMIN", "فقط مدير النظام يمكنه حذف مجلد رئيسي");
    if (acc.folders.some(f => f.parentId === id)) throw new HttpError(400, "احذف المجلدات الفرعية أولا");
    if (await prisma.archiveRecord.count({ where: { folderId: id, deletedAt: null } })) {
      throw new HttpError(400, "المجلد يحتوي على سجلات، لا يمكن حذفه");
    }
    await prisma.archiveFolder.update({ where: { id }, data: { deletedAt: new Date() } });
    await log(user.id, "FOLDER_DELETE", "folder", id, folder.ownerId, { name: folder.name });
    res.json({ success: true });
  }));

  // ---------- folder permissions ----------
  app.get(`${R}/folders/:id/permissions`, authenticate, handle(async (req, res) => {
    const user: SessionUser = req.user;
    const id = Number(req.params.id);
    const acc = await accessFor(user);
    if (!acc.byId.get(id)) throw new HttpError(404, "المجلد غير موجود");
    ensure(acc.perms(id).manage);
    const rows = await prisma.folderPermission.findMany({
      where: { folderId: id },
      include: { user: { select: { id: true, name: true, email: true, isActive: true } } },
    });
    res.json(rows);
  }));

  app.put(`${R}/folders/:id/permissions`, authenticate, handle(async (req, res) => {
    const user: SessionUser = req.user;
    const id = Number(req.params.id);
    const acc = await accessFor(user);
    const folder = acc.byId.get(id);
    if (!folder) throw new HttpError(404, "المجلد غير موجود");
    ensure(acc.perms(id).manage);

    const targetId = Number(req.body?.userId);
    const target = await prisma.user.findUnique({ where: { id: targetId } });
    if (!target) throw new HttpError(400, "المستخدم غير موجود");
    // Owners can only give access to users they created; the main admin to anyone.
    if (user.role !== "ADMIN") ensure(target.createdById === user.id, "يمكنك منح الصلاحيات للمستخدمين الذين أنشأتهم فقط");

    const p = {
      canView: !!req.body?.canView,
      canAdd: !!req.body?.canAdd,
      canEdit: !!req.body?.canEdit,
      canDelete: !!req.body?.canDelete,
    };
    if (p.canAdd || p.canEdit || p.canDelete) p.canView = true;

    if (!p.canView) {
      await prisma.folderPermission.deleteMany({ where: { folderId: id, userId: targetId } });
      await log(user.id, "PERMISSION_REMOVE", "folder", id, folder.ownerId, { userId: targetId, user: target.email });
    } else {
      await prisma.folderPermission.upsert({
        where: { folderId_userId: { folderId: id, userId: targetId } },
        create: { folderId: id, userId: targetId, ...p },
        update: p,
      });
      await log(user.id, "PERMISSION_SET", "folder", id, folder.ownerId, { userId: targetId, user: target.email, ...p });
    }
    res.json({ success: true });
  }));

  // ---------- users (created by owners) ----------
  const userSelect = {
    id: true, name: true, email: true, role: true, isActive: true, createdById: true, createdAt: true, totpEnabled: true, microsoftId: true,
  } as const;

  app.get(`${R}/users`, authenticate, handle(async (req, res) => {
    const user: SessionUser = req.user;
    if (user.role === "ADMIN") {
      return res.json(await prisma.user.findMany({ select: userSelect, orderBy: { id: "asc" } }));
    }
    ensure(await isOwnerOfAnything(user.id));
    res.json(await prisma.user.findMany({ where: { createdById: user.id }, select: userSelect, orderBy: { id: "asc" } }));
  }));

  app.post(`${R}/users`, authenticate, handle(async (req, res) => {
    const user: SessionUser = req.user;
    ensure(user.role === "ADMIN" || (await isOwnerOfAnything(user.id)), "فقط مالك مجلد يمكنه إنشاء مستخدمين");
    const name = text(req.body?.name, "الاسم", true, 200)!;
    const email = text(req.body?.email, "البريد الإلكتروني", true, 200)!.toLowerCase();
    const role = user.role === "ADMIN" && req.body?.role === "ADMIN" ? "ADMIN" : "USER";
    // With Microsoft sign-in on, only main admins get a password; others sign in with their company account
    // (an unknown random password is stored so the password sign-in can never match).
    const usesMicrosoft = microsoftEnabled() && role !== "ADMIN";
    const password = usesMicrosoft ? crypto.randomBytes(32).toString("base64") : String(req.body?.password || "");
    if (password.length < MIN_PASSWORD_LENGTH) throw new HttpError(400, `كلمة المرور ${MIN_PASSWORD_LENGTH} أحرف على الأقل`);
    if (await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } } })) {
      throw new HttpError(409, "البريد الإلكتروني مستخدم من قبل");
    }
    const created = await prisma.user.create({
      data: { name, email, password: await bcrypt.hash(password, 10), role, createdById: user.id },
      select: userSelect,
    });
    await log(user.id, "USER_CREATE", "user", created.id, user.id, { name, email, role: created.role, ...(usesMicrosoft ? { microsoft: true } : {}) });
    if (!usesMicrosoft) return res.json(created);
    // Microsoft users get an invitation email with the link (or the admin copies the text).
    res.json({ ...created, ...(await invite(user.id, created)) });
  }));

  const invite = async (actorId: number, target: { id: number; name: string | null; email: string; createdById: number | null }) => {
    const actor = await prisma.user.findUnique({ where: { id: actorId }, select: { name: true, email: true } });
    const status = await sendInvite(target.email, target.name, actor?.name || actor?.email || "مدير النظام");
    if (status === "sent") await log(actorId, "USER_INVITE", "user", target.id, target.createdById ?? actorId, { email: target.email });
    return { invite: status, inviteText: inviteText(target.name, target.email) };
  };

  // Send the invitation again (or get the text to send by hand).
  app.post(`${R}/users/:id/invite`, authenticate, handle(async (req, res) => {
    const user: SessionUser = req.user;
    const target = await prisma.user.findUnique({ where: { id: Number(req.params.id) } });
    if (!target) throw new HttpError(404, "المستخدم غير موجود");
    ensure(user.role === "ADMIN" || target.createdById === user.id, "يمكنك دعوة المستخدمين الذين أنشأتهم فقط");
    if (!microsoftEnabled() || target.role === "ADMIN") throw new HttpError(400, "الدعوة لمستخدمي حساب Microsoft فقط");
    if (!target.isActive) throw new HttpError(400, "هذا الحساب موقوف");
    res.json(await invite(user.id, target));
  }));

  // Main admin: reset the authenticator for someone who lost their phone.
  // They will scan a new QR code at their next sign-in.
  app.post(`${R}/users/:id/reset-mfa`, authenticate, handle(async (req, res) => {
    const user: SessionUser = req.user;
    ensure(user.role === "ADMIN", "فقط مدير النظام يمكنه إعادة ضبط التحقق بخطوتين");
    const id = Number(req.params.id);
    const target = await prisma.user.findUnique({ where: { id } });
    if (!target) throw new HttpError(404, "المستخدم غير موجود");
    const updated = await prisma.user.update({
      where: { id }, data: { totpEnabled: false, totpSecret: null, totpLastStep: null, tokenVersion: { increment: 1 } }, select: userSelect,
    });
    await log(user.id, "MFA_RESET", "user", id, target.createdById ?? user.id, { email: target.email });
    res.json(updated);
  }));

  app.put(`${R}/users/:id`, authenticate, handle(async (req, res) => {
    const user: SessionUser = req.user;
    const id = Number(req.params.id);
    const target = await prisma.user.findUnique({ where: { id } });
    if (!target) throw new HttpError(404, "المستخدم غير موجود");
    ensure(user.role === "ADMIN" || target.createdById === user.id, "يمكنك تعديل المستخدمين الذين أنشأتهم فقط");
    if (id === user.id && req.body?.isActive === false) throw new HttpError(400, "لا يمكنك إيقاف حسابك");

    const data: any = {};
    const changes: Record<string, any> = {};
    if (req.body?.name !== undefined) { data.name = text(req.body.name, "الاسم", true, 200); changes.name = data.name; }
    if (req.body?.email !== undefined) {
      data.email = text(req.body.email, "البريد الإلكتروني", true, 200)!.toLowerCase();
      if (data.email !== target.email.toLowerCase()) {
        if (await prisma.user.findFirst({ where: { id: { not: id }, email: { equals: data.email, mode: "insensitive" } } })) {
          throw new HttpError(409, "البريد الإلكتروني مستخدم من قبل");
        }
        // New email: the next Microsoft sign-in links the account again.
        data.microsoftId = null;
        data.tokenVersion = { increment: 1 };
        changes.email = data.email;
      } else delete data.email;
    }
    if (req.body?.password && microsoftEnabled() && target.role !== "ADMIN") {
      throw new HttpError(400, "هذا المستخدم يدخل بحساب Microsoft، لا يحتاج كلمة مرور");
    }
    if (req.body?.password) {
      if (String(req.body.password).length < MIN_PASSWORD_LENGTH) throw new HttpError(400, `كلمة المرور ${MIN_PASSWORD_LENGTH} أحرف على الأقل`);
      data.password = await bcrypt.hash(String(req.body.password), 10);
      changes.password = "changed";
    }
    if (typeof req.body?.isActive === "boolean") { data.isActive = req.body.isActive; changes.isActive = data.isActive; }
    // A new password or disabling the account ends the person's open sessions.
    if (data.password || data.isActive === false) data.tokenVersion = { increment: 1 };

    const updated = await prisma.user.update({ where: { id }, data, select: userSelect });
    const action = changes.isActive === false ? "USER_DISABLE" : changes.isActive === true ? "USER_ENABLE" : "USER_UPDATE";
    await log(user.id, action, "user", id, target.createdById ?? user.id, { email: updated.email, ...changes });
    res.json(updated);
  }));

  // ---------- records ----------
  const recordInclude = {
    folder: { select: { id: true, name: true } },
    createdBy: { select: { id: true, name: true, email: true } },
    updatedBy: { select: { id: true, name: true, email: true } },
    files: { where: { deletedAt: null }, select: { id: true, originalName: true, mimeType: true, size: true, createdAt: true } },
  } as const;

  const RECORD_FIELDS = ["mailType", "party", "referenceNumber", "subject", "notes", "letterDate", "recipientName", "documentInfo", "fileName"] as const;

  const parseRecord = (body: any, partial: boolean) => {
    const data: Record<string, any> = {};
    const has = (k: string) => !partial || body?.[k] !== undefined;
    if (has("mailType")) {
      if (body?.mailType !== "INCOMING" && body?.mailType !== "OUTGOING") throw new HttpError(400, "اختر نوع البريد: وارد أو صادر");
      data.mailType = body.mailType as MailType;
    }
    if (has("party")) data.party = text(body?.party, "الجهة", true, 300);
    if (has("referenceNumber")) data.referenceNumber = text(body?.referenceNumber, "الرقم الإشاري", true, 100);
    if (has("subject")) data.subject = text(body?.subject, "الموضوع", true, 2000);
    if (has("notes")) data.notes = text(body?.notes, "ملاحظات", false, 5000);
    if (has("letterDate")) {
      const d = new Date(String(body?.letterDate || ""));
      if (!body?.letterDate || isNaN(d.getTime())) throw new HttpError(400, "الحقل مطلوب: تاريخ الرسالة");
      data.letterDate = d;
    }
    if (has("recipientName")) data.recipientName = text(body?.recipientName, "اسم المستلم", false, 300);
    if (has("documentInfo")) data.documentInfo = text(body?.documentInfo, "الوثيقة", false, 500);
    if (has("fileName")) data.fileName = text(body?.fileName, "اسم الملف", true, 300);
    return data;
  };

  const ensureUniqueReference = async (ref: string, exceptId?: number) => {
    const dup = await prisma.archiveRecord.findFirst({
      where: {
        deletedAt: null,
        referenceNumber: { equals: ref, mode: "insensitive" },
        ...(exceptId ? { NOT: { id: exceptId } } : {}),
      },
    });
    if (dup) throw new HttpError(409, `الرقم الإشاري "${ref}" مستخدم في سجل آخر`);
  };

  const loadRecord = async (id: number) => {
    const rec = await prisma.archiveRecord.findFirst({ where: { id, deletedAt: null }, include: recordInclude });
    if (!rec) throw new HttpError(404, "السجل غير موجود");
    return rec;
  };

  // Filters shared by the list, the Excel export and the summary page.
  const recordFilter = (query: any, acc: Awaited<ReturnType<typeof accessFor>>) => {
    let folderIds: number[];
    if (query.folderId) {
      const fid = Number(query.folderId);
      ensure(acc.perms(fid).view);
      folderIds = query.recursive === "1" ? acc.descendants(fid).filter(id => acc.perms(id).view) : [fid];
    } else {
      folderIds = acc.visibleIds();
    }

    const where: Prisma.ArchiveRecordWhereInput = { deletedAt: null, folderId: { in: folderIds } };
    const q = typeof query.q === "string" ? cleanQuery(query.q) : "";
    if (q) {
      where.OR = [
        ...["party", "referenceNumber", "subject", "notes", "recipientName", "documentInfo", "fileName"]
          .map(f => ({ [f]: { contains: q, mode: "insensitive" as const } })),
        // words inside the attached PDF / Word files
        { files: { some: { deletedAt: null, textContent: { contains: fileQuery(q), mode: "insensitive" as const } } } },
      ];
    }
    if (query.mailType === "INCOMING" || query.mailType === "OUTGOING") where.mailType = query.mailType;
    const range: any = {};
    if (query.from) { const d = new Date(String(query.from)); if (!isNaN(d.getTime())) range.gte = d; }
    if (query.to) { const d = new Date(String(query.to)); if (!isNaN(d.getTime())) { d.setHours(23, 59, 59, 999); range.lte = d; } }
    if (Object.keys(range).length) where.letterDate = range;
    return { where, folderIds, q };
  };

  app.get(`${R}/records`, authenticate, handle(async (req, res) => {
    const user: SessionUser = req.user;
    const acc = await accessFor(user);
    const { where, q } = recordFilter(req.query, acc);

    const take = Math.min(Number(req.query.limit) || 50, 200);
    const page = Math.max(Number(req.query.page) || 1, 1);
    const [total, items] = await Promise.all([
      prisma.archiveRecord.count({ where }),
      prisma.archiveRecord.findMany({
        where, include: recordInclude, orderBy: [{ letterDate: "desc" }, { id: "desc" }], take, skip: (page - 1) * take,
      }),
    ]);
    // Tell the page which results were found only inside the attached files.
    let inFiles = new Set<number>();
    if (q && items.length) {
      const hits = await prisma.archiveFile.findMany({
        where: { recordId: { in: items.map(r => r.id) }, deletedAt: null, textContent: { contains: fileQuery(q), mode: "insensitive" } },
        select: { recordId: true },
      });
      inFiles = new Set(hits.map(h => h.recordId));
    }
    res.json({
      total, page, pageSize: take,
      items: items.map(r => ({ ...r, perms: acc.perms(r.folderId), foundInFile: inFiles.has(r.id) })),
    });
  }));

  // Excel file of the records that match the chosen folder, search and filters.
  app.get(`${R}/records/export`, authenticate, handle(async (req, res) => {
    const user: SessionUser = req.user;
    const acc = await accessFor(user);
    const { where, q } = recordFilter(req.query, acc);
    const oldestFirst = req.query.sort === "asc";
    const MAX_ROWS = 10_000;
    const rows = await prisma.archiveRecord.findMany({
      where, include: recordInclude,
      orderBy: [{ letterDate: oldestFirst ? "asc" : "desc" }, { id: oldestFirst ? "asc" : "desc" }],
      take: MAX_ROWS,
    });
    const me = await prisma.user.findUnique({ where: { id: user.id }, select: { name: true, email: true } });
    const folder = req.query.folderId ? acc.byId.get(Number(req.query.folderId)) : undefined;

    // ---- colours (same as the website) ----
    const INK = "FF541C2C", GOLD = "FFAA7A51", PAPER = "FFFBF7F0", RULE = "FFE7DFD2", MUTED = "FF6B5D53";
    const IN_FG = "FF145B5E", IN_BG = "FFE6F3F2", OUT_FG = "FF8A4510", OUT_BG = "FFFBEDE2";
    const FONT = "Arial";
    const thin = { style: "thin" as const, color: { argb: RULE } };
    const border = { top: thin, bottom: thin, left: thin, right: thin };

    // Local date/time for Excel (Excel has no time zones).
    const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000);
    const dmy = (iso: string) => { const [y, m, d] = iso.split("-"); return `${d}/${m}/${y}`; };
    const two = (n: number) => String(n).padStart(2, "0");
    const now = new Date();
    const nowText = `${two(now.getDate())}/${two(now.getMonth() + 1)}/${now.getFullYear()} ${two(now.getHours())}:${two(now.getMinutes())}`;

    const columns = [
      { header: "م", key: "n", width: 6, align: "center" },
      { header: "نوع البريد", key: "mailType", width: 13, align: "center" },
      { header: "الرقم الإشاري", key: "referenceNumber", width: 24, align: "right" },
      { header: "الجهة", key: "party", width: 26, align: "right" },
      { header: "الموضوع", key: "subject", width: 48, align: "right", wrap: true },
      { header: "تاريخ الرسالة", key: "letterDate", width: 16, align: "center" },
      { header: "اسم المستلم", key: "recipientName", width: 22, align: "right" },
      { header: "الوثيقة", key: "documentInfo", width: 20, align: "right" },
      { header: "اسم الملف", key: "fileName", width: 24, align: "right" },
      { header: "ملاحظات", key: "notes", width: 36, align: "right", wrap: true },
      { header: "المجلد", key: "folder", width: 24, align: "right" },
      { header: "عدد الملفات", key: "files", width: 14, align: "center" },
      { header: "أضافه", key: "createdBy", width: 22, align: "right" },
      { header: "تاريخ الأرشفة", key: "createdAt", width: 19, align: "center" },
    ] as const;
    const lastCol = columns.length;
    const colLetter = (n: number) => String.fromCharCode(64 + n);

    const wb = new ExcelJS.Workbook();
    wb.creator = "IPH Archive";
    wb.created = now;
    const ws = wb.addWorksheet("السجلات", {
      views: [{ rightToLeft: true, state: "frozen", ySplit: 5, showGridLines: false }],
      pageSetup: {
        paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0,
        margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.6, header: 0.3, footer: 0.3 },
        printTitlesRow: "5:5",
      },
      headerFooter: { oddFooter: "&Lصفحة &P من &N&R&D" },
    });
    ws.columns = columns.map(c => ({ key: c.key, width: c.width }));

    // ---- title block (rows 1-3) ----
    const incoming = rows.filter(r => r.mailType === "INCOMING").length;
    const outgoing = rows.length - incoming;
    const filterParts = [
      `المجلد: ${folder ? folder.name : "كل المجلدات"}${folder && req.query.recursive === "1" ? " (مع المجلدات الفرعية)" : ""}`,
      `الفترة: ${req.query.from ? dmy(String(req.query.from)) : "البداية"} إلى ${req.query.to ? dmy(String(req.query.to)) : "اليوم"}`,
      `النوع: ${req.query.mailType === "INCOMING" ? "وارد" : req.query.mailType === "OUTGOING" ? "صادر" : "الكل"}`,
      ...(q ? [`بحث: ${q}`] : []),
      `الترتيب: ${oldestFirst ? "الأقدم أولا" : "الأحدث أولا"}`,
    ];
    const titleRows: [string, number, boolean, string][] = [
      ["أرشيف البريد — سجل البريد الوارد والصادر", 18, true, INK],
      [filterParts.join("     |     "), 11, false, MUTED],
      [`عدد السجلات: ${rows.length}   (وارد ${incoming} — صادر ${outgoing})     |     تاريخ التصدير: ${nowText}     |     بواسطة: ${me?.name || me?.email || ""}`, 11, false, MUTED],
    ];
    titleRows.forEach(([text, size, bold, color], i) => {
      const r = i + 1;
      ws.mergeCells(r, 1, r, lastCol);
      const cell = ws.getCell(r, 1);
      cell.value = text;
      cell.font = { name: FONT, size, bold, color: { argb: color } };
      cell.alignment = { horizontal: "right", vertical: "middle", readingOrder: "rtl" };
      ws.getRow(r).height = i === 0 ? 30 : 20;
    });
    // gold rule under the title block
    for (let c = 1; c <= lastCol; c++) ws.getCell(3, c).border = { bottom: { style: "medium", color: { argb: GOLD } } };
    ws.getRow(4).height = 8;

    // ---- header (row 5) ----
    const header = ws.getRow(5);
    columns.forEach((c, i) => {
      const cell = header.getCell(i + 1);
      cell.value = c.header;
      cell.font = { name: FONT, size: 11, bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: INK } };
      // room on the left for the filter arrow
      cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true, readingOrder: "rtl" };
      cell.border = { top: thin, bottom: { style: "medium", color: { argb: GOLD } }, left: thin, right: thin };
    });
    header.height = 32;

    // ---- data rows ----
    rows.forEach((r, i) => {
      const row = ws.addRow({
        n: i + 1,
        mailType: r.mailType === "INCOMING" ? "وارد" : "صادر",
        referenceNumber: r.referenceNumber,
        party: r.party,
        subject: r.subject,
        letterDate: r.letterDate, // stored as the date at midnight UTC
        recipientName: r.recipientName || "",
        documentInfo: r.documentInfo || "",
        fileName: r.fileName,
        notes: r.notes || "",
        folder: r.folder.name,
        files: r.files.length,
        createdBy: r.createdBy?.name || r.createdBy?.email || "",
        createdAt: local(r.createdAt),
      });
      const band = i % 2 === 1;
      columns.forEach((c, ci) => {
        const cell = row.getCell(ci + 1);
        cell.font = { name: FONT, size: 11, color: { argb: "FF2A1D18" } };
        cell.alignment = { horizontal: c.align as any, vertical: "top", wrapText: !!(c as any).wrap, readingOrder: "rtl" };
        cell.border = border;
        if (band) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: PAPER } };
      });
      const type = row.getCell(2);
      const isIn = r.mailType === "INCOMING";
      type.font = { name: FONT, size: 11, bold: true, color: { argb: isIn ? IN_FG : OUT_FG } };
      type.fill = { type: "pattern", pattern: "solid", fgColor: { argb: isIn ? IN_BG : OUT_BG } };
      row.getCell(1).font = { name: FONT, size: 10, color: { argb: MUTED } };
      row.getCell(3).font = { name: FONT, size: 11, bold: true, color: { argb: INK } };
      row.getCell(6).numFmt = "dd/mm/yyyy";
      row.getCell(14).numFmt = "dd/mm/yyyy hh:mm";
    });

    // ---- totals row ----
    const lastData = 5 + rows.length;
    const totals = ws.getRow(lastData + 1);
    ws.mergeCells(lastData + 1, 1, lastData + 1, 5);
    totals.getCell(1).value = `المجموع: ${rows.length} سجل   —   وارد ${incoming}   —   صادر ${outgoing}`;
    totals.getCell(12).value = rows.reduce((s, r) => s + r.files.length, 0);
    for (let c = 1; c <= lastCol; c++) {
      const cell = totals.getCell(c);
      cell.font = { name: FONT, size: 11, bold: true, color: { argb: INK } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF3ECE0" } };
      cell.border = { top: { style: "medium", color: { argb: GOLD } }, bottom: thin };
      cell.alignment = { horizontal: c === 12 ? "center" : "right", vertical: "middle", readingOrder: "rtl" };
    }
    totals.height = 24;
    if (rows.length >= MAX_ROWS) {
      const note = ws.getCell(lastData + 3, 1);
      note.value = `تم تصدير أول ${MAX_ROWS} سجل فقط. ضيّق الفترة أو الفلاتر لتصدير الباقي.`;
      note.font = { name: FONT, size: 10, italic: true, color: { argb: MUTED } };
    }

    // filter arrows on the header row (Excel's own filter)
    ws.autoFilter = { from: { row: 5, column: 1 }, to: { row: Math.max(lastData, 5), column: lastCol } };

    await log(user.id, "RECORDS_EXPORT", "record", null, folder?.ownerId ?? null, {
      rows: rows.length, folder: folder?.name ?? null, q: q || null,
      from: req.query.from || null, to: req.query.to || null, mailType: req.query.mailType || null,
    });
    const safe = (folder?.name || "archive").replace(/[\\/:*?"<>|]+/g, " ").trim();
    const name = `${safe}_${now.toISOString().slice(0, 10)}.xlsx`;
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="archive.xlsx"; filename*=UTF-8''${encodeURIComponent(name)}`);
    res.setHeader("X-Total-Rows", String(rows.length));
    await wb.xlsx.write(res);
    res.end();
  }));

  // Counts for the summary page: by month (last 12 months), by main folder, and totals.
  app.get(`${R}/stats`, authenticate, handle(async (req, res) => {
    const user: SessionUser = req.user;
    const acc = await accessFor(user);
    const { where, folderIds } = recordFilter({ ...req.query, recursive: "1" }, acc);

    const [incoming, outgoing, files] = await Promise.all([
      prisma.archiveRecord.count({ where: { ...where, mailType: "INCOMING" } }),
      prisma.archiveRecord.count({ where: { ...where, mailType: "OUTGOING" } }),
      prisma.archiveFile.count({ where: { deletedAt: null, record: where } }),
    ]);

    // Last 12 months, oldest first.
    const start = new Date();
    start.setDate(1); start.setHours(0, 0, 0, 0); start.setMonth(start.getMonth() - 11);
    const recent = await prisma.archiveRecord.findMany({
      where: { AND: [where, { letterDate: { gte: start } }] }, select: { letterDate: true, mailType: true },
    });
    const months: { month: string; incoming: number; outgoing: number }[] = [];
    for (let i = 0; i < 12; i++) {
      const d = new Date(start); d.setMonth(start.getMonth() + i);
      months.push({ month: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`, incoming: 0, outgoing: 0 });
    }
    for (const r of recent) {
      const key = `${r.letterDate.getFullYear()}-${String(r.letterDate.getMonth() + 1).padStart(2, "0")}`;
      const m = months.find(x => x.month === key);
      if (m) r.mailType === "INCOMING" ? m.incoming++ : m.outgoing++;
    }

    // Per top-level visible folder (records of subfolders counted in their main folder).
    const grouped = await prisma.archiveRecord.groupBy({ by: ["folderId", "mailType"], where, _count: true });
    const visible = new Set(folderIds);
    const topOf = (id: number) => {
      let f = acc.byId.get(id);
      while (f && f.parentId && visible.has(f.parentId)) f = acc.byId.get(f.parentId);
      return f;
    };
    const byFolder = new Map<number, { id: number; name: string; incoming: number; outgoing: number }>();
    for (const g of grouped) {
      const top = topOf(g.folderId);
      if (!top) continue;
      const row = byFolder.get(top.id) || { id: top.id, name: top.name, incoming: 0, outgoing: 0 };
      if (g.mailType === "INCOMING") row.incoming += g._count; else row.outgoing += g._count;
      byFolder.set(top.id, row);
    }
    res.json({
      totals: { incoming, outgoing, records: incoming + outgoing, files },
      months,
      folders: [...byFolder.values()].sort((a, b) => (b.incoming + b.outgoing) - (a.incoming + a.outgoing)),
    });
  }));

  app.get(`${R}/records/:id`, authenticate, handle(async (req, res) => {
    const user: SessionUser = req.user;
    const rec = await loadRecord(Number(req.params.id));
    const acc = await accessFor(user);
    ensure(acc.perms(rec.folderId).view);
    res.json({ ...rec, perms: acc.perms(rec.folderId) });
  }));

  app.post(`${R}/records`, authenticate, receiveFiles, handle(async (req, res) => {
    const user: SessionUser = req.user;
    const files = (req.files as Express.Multer.File[]) || [];
    const folderId = Number(req.body?.folderId);
    const acc = await accessFor(user);
    const folder = acc.byId.get(folderId);
    if (!folder) throw new HttpError(400, "اختر المجلد");
    ensure(acc.perms(folderId).add, "ليس لديك صلاحية الإضافة في هذا المجلد");
    const data = parseRecord(req.body, false);
    if (files.length === 0) throw new HttpError(400, "أرفق ملفا واحدا على الأقل");
    await ensureUniqueReference(data.referenceNumber);

    const rec = await prisma.archiveRecord.create({
      data: {
        ...(data as any),
        folderId,
        createdById: user.id,
        files: {
          create: files.map(f => ({
            originalName: fixFileName(f.originalname), storedName: storedNameOf(f), mimeType: f.mimetype, size: f.size, uploadedById: user.id,
          })),
        },
      },
      include: recordInclude,
    });
    indexer.indexNewFiles();
    await log(user.id, "RECORD_CREATE", "record", rec.id, folder.ownerId, {
      referenceNumber: rec.referenceNumber, subject: rec.subject, folder: folder.name, files: rec.files.map(f => f.originalName),
    });
    res.json(rec);
  }));

  app.put(`${R}/records/:id`, authenticate, handle(async (req, res) => {
    const user: SessionUser = req.user;
    const rec = await loadRecord(Number(req.params.id));
    const acc = await accessFor(user);
    ensure(acc.perms(rec.folderId).edit, "ليس لديك صلاحية التعديل");
    const data = parseRecord(req.body, true);

    // Moving to another folder needs "add" there.
    if (req.body?.folderId !== undefined && Number(req.body.folderId) !== rec.folderId) {
      const target = Number(req.body.folderId);
      if (!acc.byId.get(target)) throw new HttpError(400, "المجلد غير موجود");
      ensure(acc.perms(target).add, "ليس لديك صلاحية الإضافة في المجلد الجديد");
      ensure(acc.byId.get(target)!.ownerId === acc.byId.get(rec.folderId)!.ownerId, "لا يمكن النقل إلى أرشيف مالك آخر");
      data.folderId = target;
    }
    if (data.referenceNumber) await ensureUniqueReference(data.referenceNumber, rec.id);

    // Keep old → new values for the log.
    const changes: Record<string, { from: any; to: any }> = {};
    for (const k of [...RECORD_FIELDS, "folderId"] as const) {
      if (!(k in data)) continue;
      const before = (rec as any)[k];
      const after = data[k];
      const norm = (v: any) => (v instanceof Date ? v.toISOString().slice(0, 10) : v ?? null);
      if (norm(before) !== norm(after)) changes[k] = { from: norm(before), to: norm(after) };
    }
    if (Object.keys(changes).length === 0) return res.json({ ...rec, perms: acc.perms(rec.folderId) });

    const updated = await prisma.archiveRecord.update({
      where: { id: rec.id }, data: { ...data, updatedById: user.id }, include: recordInclude,
    });
    await log(user.id, "RECORD_UPDATE", "record", rec.id, acc.byId.get(rec.folderId)!.ownerId, {
      referenceNumber: updated.referenceNumber, changes,
    });
    res.json({ ...updated, perms: acc.perms(updated.folderId) });
  }));

  app.delete(`${R}/records/:id`, authenticate, handle(async (req, res) => {
    const user: SessionUser = req.user;
    const rec = await loadRecord(Number(req.params.id));
    const acc = await accessFor(user);
    ensure(acc.perms(rec.folderId).delete, "ليس لديك صلاحية الحذف");
    // Soft delete: the record and its files stay in the database and on disk.
    await prisma.archiveRecord.update({ where: { id: rec.id }, data: { deletedAt: new Date(), deletedById: user.id } });
    await log(user.id, "RECORD_DELETE", "record", rec.id, acc.byId.get(rec.folderId)!.ownerId, {
      referenceNumber: rec.referenceNumber, subject: rec.subject,
    });
    res.json({ success: true });
  }));

  // ---------- files ----------
  app.post(`${R}/records/:id/files`, authenticate, receiveFiles, handle(async (req, res) => {
    const user: SessionUser = req.user;
    const files = (req.files as Express.Multer.File[]) || [];
    const rec = await loadRecord(Number(req.params.id));
    const acc = await accessFor(user);
    ensure(acc.perms(rec.folderId).edit, "ليس لديك صلاحية التعديل");
    if (!files.length) throw new HttpError(400, "اختر ملفا");
    await prisma.archiveFile.createMany({
      data: files.map(f => ({
        recordId: rec.id, originalName: fixFileName(f.originalname), storedName: storedNameOf(f), mimeType: f.mimetype, size: f.size, uploadedById: user.id,
      })),
    });
    indexer.indexNewFiles();
    await log(user.id, "FILE_UPLOAD", "record", rec.id, acc.byId.get(rec.folderId)!.ownerId, {
      referenceNumber: rec.referenceNumber, files: files.map(f => fixFileName(f.originalname)),
    });
    res.json(await loadRecord(rec.id));
  }));

  const loadFile = async (id: number) => {
    const file = await prisma.archiveFile.findFirst({ where: { id, deletedAt: null }, include: { record: true } });
    if (!file || file.record.deletedAt) throw new HttpError(404, "الملف غير موجود");
    return file;
  };

  app.delete(`${R}/files/:id`, authenticate, handle(async (req, res) => {
    const user: SessionUser = req.user;
    const file = await loadFile(Number(req.params.id));
    const acc = await accessFor(user);
    ensure(acc.perms(file.record.folderId).edit, "ليس لديك صلاحية التعديل");
    const remaining = await prisma.archiveFile.count({ where: { recordId: file.recordId, deletedAt: null } });
    if (remaining <= 1) throw new HttpError(400, "يجب أن يبقى ملف واحد على الأقل في السجل");
    await prisma.archiveFile.update({ where: { id: file.id }, data: { deletedAt: new Date() } });
    await log(user.id, "FILE_DELETE", "record", file.recordId, acc.byId.get(file.record.folderId)!.ownerId, {
      referenceNumber: file.record.referenceNumber, file: file.originalName,
    });
    res.json({ success: true });
  }));

  app.get(`${R}/files/:id`, authenticate, handle(async (req, res) => {
    const user: SessionUser = req.user;
    const file = await loadFile(Number(req.params.id));
    const acc = await accessFor(user);
    ensure(acc.perms(file.record.folderId).view);

    const full = path.resolve(UPLOAD_ROOT, file.storedName);
    if (!full.startsWith(UPLOAD_ROOT + path.sep) || !fs.existsSync(full)) throw new HttpError(404, "الملف غير موجود على الخادم");

    const download = req.query.download === "1";
    await log(user.id, download ? "FILE_DOWNLOAD" : "FILE_VIEW", "record", file.recordId, acc.byId.get(file.record.folderId)!.ownerId, {
      referenceNumber: file.record.referenceNumber, file: file.originalName,
    });
    res.setHeader("Content-Type", file.mimeType);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader(
      "Content-Disposition",
      `${download ? "attachment" : "inline"}; filename="file${path.extname(file.storedName)}"; filename*=UTF-8''${encodeURIComponent(file.originalName)}`
    );
    res.sendFile(full);
  }));

  // ---------- log ----------
  app.get(`${R}/logs`, authenticate, handle(async (req, res) => {
    const user: SessionUser = req.user;
    const where: Prisma.ArchiveLogWhereInput = {};
    if (user.role !== "ADMIN") {
      ensure(await isOwnerOfAnything(user.id), "سجل العمليات متاح لمالك المجلد ومدير النظام فقط");
      where.ownerId = user.id;
    }
    if (typeof req.query.action === "string" && req.query.action) where.action = req.query.action;
    if (req.query.userId) where.userId = Number(req.query.userId);
    const range: any = {};
    if (req.query.from) { const d = new Date(String(req.query.from)); if (!isNaN(d.getTime())) range.gte = d; }
    if (req.query.to) { const d = new Date(String(req.query.to)); if (!isNaN(d.getTime())) { d.setHours(23, 59, 59, 999); range.lte = d; } }
    if (Object.keys(range).length) where.createdAt = range;

    const take = Math.min(Number(req.query.limit) || 100, 500);
    const page = Math.max(Number(req.query.page) || 1, 1);
    const [total, items] = await Promise.all([
      prisma.archiveLog.count({ where }),
      prisma.archiveLog.findMany({
        where, orderBy: { id: "desc" }, take, skip: (page - 1) * take,
        include: { user: { select: { id: true, name: true, email: true } } },
      }),
    ]);
    res.json({ total, page, pageSize: take, items });
  }));

  return { log };
}
