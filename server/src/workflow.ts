// Workflow of every new code (and new version), with Document Control (مراقبة الوثائق).
//
//   not confidential:  requester (DRAFT) -> Document Control review (DC_REVIEW) -> T approver (T_APPROVAL)
//                      -> Document Control final (DC_FINAL) -> archived in the requester's folder AND the
//                      Document Control folder (DONE)
//   confidential:      requester (DRAFT) -> T approver (T_APPROVAL) -> archived in the requester's folder only (DONE).
//                      Document Control never sees it; the record is seen only by the requester, the approver
//                      and the main admin. If the requester publishes that T level directly, it is archived at once.
//
// The code is reserved when the workflow starts (so the form / letter carries it). A rejected or withdrawn
// workflow leaves the code VOID: it is never given again.
// Every reviewer can send the document back to the requester with a note ("return"), or reject it.
import type { Express, RequestHandler } from "express";
import type { PrismaClient } from "@prisma/client";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { HttpError, UPLOAD_ROOT, fixFileName, receiveFiles, storedNameOf } from "./archive";
import type { Notify } from "./notifications";

type SessionUser = { id: number; role: string };
type Stage = "DRAFT" | "DC_REVIEW" | "T_APPROVAL" | "DC_FINAL" | "DONE" | "REJECTED" | "CANCELLED";
const OPEN: Stage[] = ["DRAFT", "DC_REVIEW", "T_APPROVAL", "DC_FINAL"];

type CodesApi = {
  codeContext: (userId: number, role: string, departmentId: number, documentTypeId: number) => Promise<any>;
  createCode: (ctx: any, title: string, creatorId: number, status?: string) => Promise<any>;
  bumpDocument: (doc: any, type: "major" | "minor", status?: string) => Promise<any>;
  mayPublish: (user: SessionUser, tGroupId: number) => Promise<boolean>;
};
type ArchiveApi = {
  log: (userId: number | null, action: string, entityType: string, entityId: number | null, ownerId: number | null, details?: any) => any;
  flow: {
    accessFor: (user: SessionUser) => Promise<any>;
    buildLetter: (user: SessionUser, documentId: number, body: any) => Promise<{ doc: any; out: Buffer; date: Date; f: Record<string, string> }>;
    indexer: { indexNewFiles: () => void };
    recordInclude: any;
    ensureUniqueReference: (ref: string, exceptId?: number) => Promise<void>;
    dcFolder: () => Promise<{ id: number; name: string; ownerId: number }>;
    handle: (fn: (req: any, res: any) => Promise<any>) => RequestHandler;
    linkCode: (recordId: number, ref: string | null) => Promise<void>;
  };
};

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const fail = (status: number, ar: string, en: string) => new HttpError(status, ar, en);
const noteOf = (v: unknown, max = 1000) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

export function registerWorkflowRoutes(app: Express, prisma: PrismaClient, authenticate: RequestHandler, codes: CodesApi, archive: ArchiveApi, notify: Notify) {
  const { log } = archive;
  const { accessFor, buildLetter, indexer, ensureUniqueReference, dcFolder } = archive.flow;
  // Same error handling as the archive; the coding system's errors carry ar / en too.
  const handle = (fn: (req: any, res: any) => Promise<any>) => archive.flow.handle(async (req, res) => {
    try { await fn(req, res); } catch (e: any) {
      if (!(e instanceof HttpError) && e?.status && e?.ar && e?.en) throw new HttpError(e.status, e.ar, e.en);
      throw e;
    }
  });

  // Requests made before the workflow existed got stage DRAFT when the column was added:
  // give the finished ones the stage that matches their status.
  void (async () => {
    for (const [status, stage] of [["APPROVED", "DONE"], ["REJECTED", "REJECTED"], ["CANCELLED", "CANCELLED"]] as const) {
      await prisma.codeRequest.updateMany({ where: { status, stage: "DRAFT" }, data: { stage } });
    }
  })().catch(e => console.error("workflow stage fix failed", e));

  // ---------- who may do what ----------
  const roleOf = async (user: SessionUser) => {
    const u = await prisma.user.findUnique({ where: { id: user.id }, select: { documentControl: true } });
    const admin = user.role === "ADMIN";
    return { admin, dc: admin || !!u?.documentControl };
  };
  // The T approver. Today only the main admin; approvers per T level can be added here later.
  const canApprove = (user: SessionUser, _r: { tGroupId: number }) => user.role === "ADMIN";

  type Req = { id: number; stage: string; confidential: boolean; requestedById: number; tGroupId: number; decidedById: number | null };
  const canSee = (user: SessionUser, role: { admin: boolean; dc: boolean }, r: Req) =>
    role.admin || r.requestedById === user.id || (!r.confidential && role.dc) || canApprove(user, r) || r.decidedById === user.id;
  const can = (user: SessionUser, role: { admin: boolean; dc: boolean }, r: Req) => {
    const mine = r.requestedById === user.id || role.admin;
    const dcStep = !r.confidential && role.dc;
    return {
      edit: r.stage === "DRAFT" && mine,
      files: (r.stage === "DRAFT" && mine) || ((r.stage === "DC_REVIEW" || r.stage === "DC_FINAL") && dcStep),
      submit: r.stage === "DRAFT" && mine,
      forward: r.stage === "DC_REVIEW" && dcStep,
      approve: r.stage === "T_APPROVAL" && canApprove(user, r),
      finalize: r.stage === "DC_FINAL" && dcStep,
      return: (r.stage === "DC_REVIEW" && dcStep) || (r.stage === "DC_FINAL" && dcStep) || (r.stage === "T_APPROVAL" && canApprove(user, r)),
      reject: (r.stage === "DC_REVIEW" && dcStep) || (r.stage === "T_APPROVAL" && canApprove(user, r)),
      cancel: OPEN.includes(r.stage as Stage) && r.requestedById === user.id,
    };
  };

  const include = {
    documentType: { select: { id: true, name: true, code: true } },
    tGroup: { select: { id: true, name: true, value: true } },
    department: { select: { id: true, name: true, shortcut: true } },
    requestedBy: { select: { id: true, name: true, email: true } },
    decidedBy: { select: { id: true, name: true, email: true } },
    document: { select: { id: true, code: true, title: true, status: true, archiveRecordId: true } },
    sourceDocument: { select: { id: true, code: true } },
    files: {
      where: { removedAt: null }, orderBy: { createdAt: "asc" as const },
      select: { id: true, originalName: true, mimeType: true, size: true, stage: true, createdAt: true, uploadedBy: { select: { id: true, name: true, email: true } } },
    },
    steps: { orderBy: { createdAt: "asc" as const }, include: { user: { select: { id: true, name: true, email: true } } } },
  } as const;

  const shape = async (user: SessionUser, role: { admin: boolean; dc: boolean }, r: any) => {
    const folder = r.folderId ? await prisma.archiveFolder.findFirst({ where: { id: r.folderId, deletedAt: null }, select: { id: true, name: true } }) : null;
    return { ...r, folder, can: can(user, role, r) };
  };

  const load = async (user: SessionUser, id: number) => {
    const r = await prisma.codeRequest.findUnique({ where: { id }, include });
    const role = await roleOf(user);
    if (!r || !canSee(user, role, r)) throw fail(404, "الطلب غير موجود", "Request not found");
    return { r, role };
  };

  const step = (requestId: number, userId: number, action: string, stage: string, note?: string | null) =>
    prisma.flowStep.create({ data: { requestId, userId, action, stage, note: note ?? null } });

  // Moves a request on only if it is still at the expected stage (two people clicking at once).
  const move = async (id: number, from: string, data: any) => {
    const done = await prisma.codeRequest.updateMany({ where: { id, stage: from }, data });
    if (!done.count) throw fail(409, "تغيّرت حالة الطلب، حدّث الصفحة", "The request has changed, refresh the page");
  };

  // ---------- start a workflow ----------
  // A new code: the number is reserved now (status DRAFT) so the letter / form carries it.
  app.post("/api/code-requests", authenticate, handle(async (req, res) => {
    const user: SessionUser = req.user;
    const { documentTypeId, departmentId } = req.body || {};
    const title = noteOf(req.body?.title, 500);
    if (!departmentId) throw fail(400, "اختر الإدارة", "Choose the department");
    if (!title) throw fail(400, "العنوان مطلوب", "Title is required");
    const ctx = await codes.codeContext(user.id, user.role, Number(departmentId), Number(documentTypeId));
    const confidential = req.body?.confidential === true;
    const document = await codes.createCode(ctx, title, user.id, "DRAFT");
    const r = await prisma.codeRequest.create({
      data: {
        kind: "NEW", title, note: noteOf(req.body?.note), documentTypeId: ctx.docType.id, tGroupId: ctx.docType.tGroupId,
        departmentId: ctx.department.id, requestedById: user.id, documentId: document.id, confidential, stage: "DRAFT",
      },
    });
    await step(r.id, user.id, "CREATE", "DRAFT", r.note);
    await log(user.id, "CODE_REQUEST", "codeRequest", r.id, null, { title, code: document.code, confidential });
    const { r: full, role } = await load(user, r.id);
    res.json(await shape(user, role, full));
  }));

  // A new version: also reserved now and goes through the same workflow.
  app.post("/api/documents/:id/bump-version", authenticate, handle(async (req, res) => {
    const user: SessionUser = req.user;
    const type = req.body?.type;
    if (type !== "major" && type !== "minor") throw fail(400, "نوع الإصدار غير صحيح", "type must be 'major' or 'minor'");
    const doc = await prisma.document.findUnique({ where: { id: Number(req.params.id) }, include: { documentType: true } });
    if (!doc) throw fail(404, "غير موجود", "Not found");
    if (user.role !== "ADMIN" && doc.creatorId !== user.id) throw fail(403, "يمكنك إنشاء إصدارات لمستنداتك فقط", "You can only create new versions of your own documents");
    if (doc.status !== "ACTIVE") throw fail(400, "لا يمكن إنشاء إصدار من رمز غير معتمد", "A new version can only come from an approved code");
    const confidential = req.body?.confidential === true;
    const document = await codes.bumpDocument(doc, type, "DRAFT");
    const r = await prisma.codeRequest.create({
      data: {
        kind: type === "major" ? "MAJOR" : "MINOR", title: doc.title, documentTypeId: doc.documentTypeId, tGroupId: doc.documentType.tGroupId,
        departmentId: doc.departmentId, sourceDocumentId: doc.id, requestedById: user.id, documentId: document.id, confidential, stage: "DRAFT",
      },
    });
    await step(r.id, user.id, "CREATE", "DRAFT", null);
    await log(user.id, "CODE_REQUEST", "codeRequest", r.id, null, { title: doc.title, from: doc.code, code: document.code, kind: r.kind });
    const { r: full, role } = await load(user, r.id);
    res.status(202).json({ pending: true, request: await shape(user, role, full) });
  }));

  // ---------- lists ----------
  // scope=queue: waiting for me as Document Control or T approver; scope=all: every request I may see; otherwise mine.
  app.get("/api/code-requests", authenticate, handle(async (req, res) => {
    const user: SessionUser = req.user;
    const role = await roleOf(user);
    const approver = canApprove(user, { tGroupId: 0 });
    const queueWhere = {
      OR: [
        ...(role.dc ? [{ confidential: false, stage: { in: ["DC_REVIEW", "DC_FINAL"] } }] : []),
        ...(approver ? [{ stage: "T_APPROVAL" }] : []),
      ],
    };
    const where = req.query.scope === "queue"
      ? (queueWhere.OR.length ? queueWhere : { id: -1 })
      : req.query.scope === "all"
        ? (role.admin ? {} : { OR: [{ requestedById: user.id }, { decidedById: user.id }, ...(role.dc ? [{ confidential: false }] : [])] })
        : { requestedById: user.id };
    const rows = await prisma.codeRequest.findMany({ where, include, orderBy: { updatedAt: "desc" }, take: 500 });
    res.json(await Promise.all(rows.filter(r => canSee(user, role, r)).map(r => shape(user, role, r))));
  }));

  app.get("/api/code-requests/count", authenticate, handle(async (req, res) => {
    const user: SessionUser = req.user;
    const role = await roleOf(user);
    const approver = canApprove(user, { tGroupId: 0 });
    const [dcCount, tCount, mine] = await Promise.all([
      role.dc ? prisma.codeRequest.count({ where: { confidential: false, stage: { in: ["DC_REVIEW", "DC_FINAL"] } } }) : 0,
      approver ? prisma.codeRequest.count({ where: { stage: "T_APPROVAL" } }) : 0,
      prisma.codeRequest.count({ where: { requestedById: user.id, stage: "DRAFT" } }),
    ]);
    res.json({ review: dcCount + tCount, mine, action: dcCount + tCount + mine });
  }));

  app.get("/api/code-requests/:id", authenticate, handle(async (req, res) => {
    const { r, role } = await load(req.user, Number(req.params.id));
    res.json(await shape(req.user, role, r));
  }));

  // ---------- the requester's details (while DRAFT) ----------
  app.put("/api/code-requests/:id", authenticate, handle(async (req, res) => {
    const user: SessionUser = req.user;
    const { r, role } = await load(user, Number(req.params.id));
    if (!can(user, role, r).edit) throw fail(403, "لا يمكن تعديل الطلب الآن", "The request cannot be changed now");
    const data: any = {};
    if (typeof req.body?.confidential === "boolean") data.confidential = req.body.confidential;
    if (req.body?.note !== undefined) data.note = noteOf(req.body.note);
    if (req.body?.folderId !== undefined) {
      if (req.body.folderId === null || req.body.folderId === "") data.folderId = null;
      else {
        const acc = await accessFor(user);
        const fid = Number(req.body.folderId);
        if (!acc.byId.get(fid) || !acc.perms(fid).add) throw fail(403, "ليس لديك صلاحية الإضافة في هذا المجلد", "You don't have permission to add to this folder");
        data.folderId = fid;
      }
    }
    if (req.body?.archiveData !== undefined) {
      const a = req.body.archiveData || {};
      const d = a.letterDate ? new Date(String(a.letterDate)) : null;
      data.archiveData = {
        mailType: a.mailType === "INCOMING" ? "INCOMING" : "OUTGOING",
        party: noteOf(a.party, 300), subject: noteOf(a.subject, 2000), notes: noteOf(a.notes, 5000),
        letterDate: d && !isNaN(d.getTime()) ? d.toISOString() : null,
      };
    }
    await prisma.codeRequest.update({ where: { id: r.id }, data });
    const { r: full } = await load(user, r.id);
    res.json(await shape(user, role, full));
  }));

  // ---------- files ----------
  app.post("/api/code-requests/:id/files", authenticate, receiveFiles, handle(async (req, res) => {
    const user: SessionUser = req.user;
    const files = (req.files as Express.Multer.File[]) || [];
    const { r, role } = await load(user, Number(req.params.id));
    if (!can(user, role, r).files) throw fail(403, "لا يمكنك رفع ملفات لهذا الطلب الآن", "You can't upload files to this request now");
    if (!files.length) throw fail(400, "اختر ملفا", "Choose a file");
    await prisma.flowFile.createMany({
      data: files.map(f => ({
        requestId: r.id, originalName: fixFileName(f.originalname), storedName: storedNameOf(f), mimeType: f.mimetype, size: f.size, stage: r.stage, uploadedById: user.id,
      })),
    });
    await step(r.id, user.id, "FILE_ADD", r.stage, files.map(f => fixFileName(f.originalname)).join("، "));
    const { r: full } = await load(user, r.id);
    res.json(await shape(user, role, full));
  }));

  app.delete("/api/code-requests/:id/files/:fileId", authenticate, handle(async (req, res) => {
    const user: SessionUser = req.user;
    const { r, role } = await load(user, Number(req.params.id));
    if (!can(user, role, r).files) throw fail(403, "لا يمكنك تعديل ملفات هذا الطلب الآن", "You can't change this request's files now");
    const file = r.files.find((f: any) => f.id === Number(req.params.fileId));
    if (!file) throw fail(404, "الملف غير موجود", "File not found");
    await prisma.flowFile.update({ where: { id: file.id }, data: { removedAt: new Date() } });
    await step(r.id, user.id, "FILE_REMOVE", r.stage, file.originalName);
    const { r: full } = await load(user, r.id);
    res.json(await shape(user, role, full));
  }));

  app.get("/api/code-requests/:id/files/:fileId", authenticate, handle(async (req, res) => {
    const user: SessionUser = req.user;
    const { r } = await load(user, Number(req.params.id));
    const file = await prisma.flowFile.findFirst({ where: { id: Number(req.params.fileId), requestId: r.id } });
    if (!file) throw fail(404, "الملف غير موجود", "File not found");
    const full = path.resolve(UPLOAD_ROOT, file.storedName);
    if (!full.startsWith(UPLOAD_ROOT + path.sep) || !fs.existsSync(full)) throw fail(404, "الملف غير موجود على الخادم", "File not found on the server");
    const download = req.query.download === "1";
    res.setHeader("Content-Type", file.mimeType);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Disposition", `${download ? "attachment" : "inline"}; filename="file${path.extname(file.storedName)}"; filename*=UTF-8''${encodeURIComponent(file.originalName)}`);
    res.sendFile(full);
  }));

  // The requester fills the letter form: preview=1 downloads it, otherwise it is attached to the request.
  app.post("/api/code-requests/:id/letter", authenticate, handle(async (req, res) => {
    const user: SessionUser = req.user;
    const { r, role } = await load(user, Number(req.params.id));
    if (!r.documentId) throw fail(400, "لا يوجد رمز لهذا الطلب", "This request has no code");
    const preview = req.query.preview === "1";
    if (!preview && !can(user, role, r).files) throw fail(403, "لا يمكنك رفع ملفات لهذا الطلب الآن", "You can't upload files to this request now");
    const { doc, out, date, f } = await buildLetter(r.requestedById === user.id ? user : { id: r.requestedById, role: "ADMIN" }, r.documentId, req.body);
    if (preview) {
      res.setHeader("Content-Type", DOCX_MIME);
      res.setHeader("Content-Disposition", `attachment; filename="letter.docx"; filename*=UTF-8''${encodeURIComponent(`${doc.code}.docx`)}`);
      return res.send(out);
    }
    const storedName = writeStored(out, ".docx");
    await prisma.flowFile.create({
      data: { requestId: r.id, originalName: `${doc.code}.docx`, storedName, mimeType: DOCX_MIME, size: out.length, stage: r.stage, uploadedById: user.id },
    });
    // The letter also fills the archive details the requester has not written yet.
    const a: any = r.archiveData || {};
    await prisma.codeRequest.update({
      where: { id: r.id },
      data: {
        archiveData: {
          mailType: a.mailType || "OUTGOING",
          party: a.party || f.to_ar || f.to_en || null,
          subject: a.subject || f.subject_ar || f.subject_en || null,
          notes: a.notes || ([f.cc_ar, f.cc_en].filter(Boolean).length ? `نسخة إلى / CC: ${[f.cc_ar, f.cc_en].filter(Boolean).join(" — ")}` : null),
          letterDate: a.letterDate || date.toISOString(),
        },
      },
    });
    await step(r.id, user.id, "FILE_ADD", r.stage, `${doc.code}.docx`);
    const { r: full } = await load(user, r.id);
    res.json(await shape(user, role, full));
  }));

  // ---------- moving the workflow ----------
  const ACTIONS = ["submit", "forward", "approve", "finalize", "return", "reject", "cancel"];
  app.post("/api/code-requests/:id/:action", authenticate, handle(async (req, res) => {
    const user: SessionUser = req.user;
    const action = String(req.params.action);
    if (!ACTIONS.includes(action)) throw fail(404, "إجراء غير معروف", "Unknown action");
    const { r, role } = await load(user, Number(req.params.id));
    const allowed = can(user, role, r) as Record<string, boolean>;
    if (!allowed[action]) throw fail(403, "لا يمكنك تنفيذ هذا الإجراء على الطلب الآن", "You can't do this on the request now");
    const note = noteOf(req.body?.note);
    if ((action === "return" || action === "reject") && !note) throw fail(400, "اكتب السبب ليعرفه صاحب الطلب", "Write the reason so the requester knows");

    if (action === "submit") {
      if (!r.files.length) throw fail(400, "أرفق المستند أولا (املأ النموذج أو ارفع ملفا)", "Attach the document first (fill the form or upload a file)");
      if (r.confidential && !r.folderId) throw fail(400, "المستند السري يُحفظ في مجلدك فقط: اختر المجلد", "A confidential document is kept only in your folder: choose the folder");
      if (r.folderId) {
        const acc = await accessFor(user);
        if (!acc.byId.get(r.folderId) || !acc.perms(r.folderId).add) throw fail(403, "لم تعد لديك صلاحية الإضافة في المجلد المختار", "You can no longer add to the chosen folder");
      }
      if (r.confidential) {
        if (await codes.mayPublish(user, r.tGroupId)) {
          // Confidential and the requester publishes this T level: archived now.
          await move(r.id, "DRAFT", { stage: "T_APPROVAL" });
          await step(r.id, user.id, "SUBMIT", "DRAFT", note);
          await archiveFlow(r.id, user.id);
        } else {
          await move(r.id, "DRAFT", { stage: "T_APPROVAL" });
          await step(r.id, user.id, "SUBMIT", "DRAFT", note);
        }
      } else {
        await move(r.id, "DRAFT", { stage: "DC_REVIEW" });
        await step(r.id, user.id, "SUBMIT", "DRAFT", note);
      }
    } else if (action === "forward") {
      await move(r.id, "DC_REVIEW", { stage: "T_APPROVAL" });
      await step(r.id, user.id, "FORWARD", "DC_REVIEW", note);
    } else if (action === "approve") {
      await move(r.id, "T_APPROVAL", { stage: r.confidential ? "T_APPROVAL" : "DC_FINAL", decidedById: user.id, decidedAt: new Date() });
      await step(r.id, user.id, "APPROVE", "T_APPROVAL", note);
      if (r.confidential) await archiveFlow(r.id, user.id);
    } else if (action === "finalize") {
      await archiveFlow(r.id, user.id, "DC_FINAL");
      await step(r.id, user.id, "FINALIZE", "DC_FINAL", note);
    } else if (action === "return") {
      await move(r.id, r.stage, { stage: "DRAFT", reason: note });
      await step(r.id, user.id, "RETURN", r.stage, note);
    } else if (action === "reject" || action === "cancel") {
      const stage = action === "reject" ? "REJECTED" : "CANCELLED";
      await move(r.id, r.stage, { stage, status: stage, reason: action === "reject" ? note : r.reason, decidedById: action === "reject" ? user.id : r.decidedById, decidedAt: new Date() });
      if (r.documentId) await prisma.document.update({ where: { id: r.documentId }, data: { status: "VOID" } });
      await step(r.id, user.id, action === "reject" ? "REJECT" : "CANCEL", r.stage, note);
    }
    await log(user.id, `FLOW_${action.toUpperCase()}`, "codeRequest", r.id, null, { title: r.title, code: r.document?.code, note });
    const { r: full } = await load(user, r.id);
    await announce(r, full.stage, action, user.id, note);
    res.json(await shape(user, role, full));
  }));

  // ---------- notifications ----------
  // Document Control people (the main admin stands in when there are none) and the T approvers.
  const dcPeople = async () => {
    const dc = await prisma.user.findMany({ where: { documentControl: true, isActive: true }, select: { id: true } });
    return dc.length ? dc.map(u => u.id) : approvers();
  };
  const approvers = async () => (await prisma.user.findMany({ where: { role: "ADMIN", isActive: true }, select: { id: true } })).map(u => u.id);

  // Tells the requester what happened and the next people that the request waits for them.
  const announce = async (r: any, stageNow: string, action: string, actorId: number, note: string | null) => {
    const code = r.document?.code ? ` (${r.document.code})` : "";
    const what = `«${r.title}»${code}`;
    const by = r.requestedBy?.name || r.requestedBy?.email || "";
    const tag = `T${r.tGroup?.value ?? ""}`;
    const link = `/codes/requests/${r.id}`;
    const others = (ids: number[]) => ids.filter(id => id !== actorId);
    const send = (ids: number[], kind: string, textAr: string, textEn: string) => notify(ids, { kind, textAr, textEn, link, requestId: r.id });
    const toRequester = (kind: string, ar: string, en: string) => send(r.requestedById === actorId && kind !== "SENT" && kind !== "ARCHIVED" ? [] : [r.requestedById], kind, ar, en);
    const reason = note ? `: ${note}` : "";

    if (action === "submit") {
      if (stageNow === "DONE") return toRequester("ARCHIVED", `أُرشف ${what} في مجلدك كمستند سري`, `${what} was archived in your folder as confidential`);
      if (stageNow === "T_APPROVAL") {
        await toRequester("SENT", `أرسلت ${what} إلى معتمِد ${tag}`, `You sent ${what} to the ${tag} approver`);
        return send(others(await approvers()), "WAITING", `${what} من ${by} بانتظار اعتمادك (سري)`, `${what} from ${by} is waiting for your approval (confidential)`);
      }
      await toRequester("SENT", `أرسلت ${what} إلى مراقبة الوثائق`, `You sent ${what} to Document Control`);
      return send(others(await dcPeople()), "WAITING", `${what} من ${by} بانتظار مراجعتك`, `${what} from ${by} is waiting for your review`);
    }
    if (action === "forward") {
      await toRequester("PROGRESS", `راجعت مراقبة الوثائق ${what} وأحالته إلى معتمِد ${tag}`, `Document Control reviewed ${what} and passed it to the ${tag} approver`);
      return send(others(await approvers()), "WAITING", `${what} من ${by} بانتظار اعتمادك`, `${what} from ${by} is waiting for your approval`);
    }
    if (action === "approve") {
      if (stageNow === "DONE") return toRequester("ARCHIVED", `اعتُمد ${what} وأُرشف في مجلدك`, `${what} was approved and archived in your folder`);
      await toRequester("APPROVED", `اعتمد معتمِد ${tag} ${what}، وهو بانتظار الاعتماد النهائي`, `The ${tag} approver approved ${what}; it waits for final approval`);
      return send(others(await dcPeople()), "WAITING", `${what} بانتظار اعتمادك النهائي`, `${what} is waiting for your final approval`);
    }
    if (action === "finalize") return toRequester("ARCHIVED", `اعتُمد ${what} نهائيا وأُرشف`, `${what} got final approval and was archived`);
    if (action === "return") return toRequester("RETURNED", `أُعيد إليك ${what} للتعديل${reason}`, `${what} was returned to you for changes${reason}`);
    if (action === "reject") return toRequester("REJECTED", `رُفض ${what}${reason}`, `${what} was rejected${reason}`);
    if (action === "cancel") {
      const holders = r.stage === "T_APPROVAL" ? await approvers() : r.stage === "DRAFT" ? [] : await dcPeople();
      return send(others(holders), "WITHDRAWN", `سحب ${by} طلب ${what}`, `${by} withdrew ${what}`);
    }
  };

  // ---------- archiving at the end ----------
  const writeStored = (buf: Buffer, ext: string) => {
    const now = new Date();
    const sub = path.join(String(now.getFullYear()), String(now.getMonth() + 1).padStart(2, "0"));
    fs.mkdirSync(path.join(UPLOAD_ROOT, sub), { recursive: true });
    const storedName = path.join(sub, crypto.randomBytes(16).toString("hex") + ext).split(path.sep).join("/");
    fs.writeFileSync(path.join(UPLOAD_ROOT, storedName), buf);
    return storedName;
  };
  const copyStored = (storedName: string) => writeStored(fs.readFileSync(path.resolve(UPLOAD_ROOT, storedName)), path.extname(storedName));

  // Saves the request's files as a record in the requester's folder and, when not confidential,
  // a copy in the Document Control folder. `from` is the stage the request must still be at.
  const archiveFlow = async (id: number, actorId: number, from = "T_APPROVAL") => {
    const r = await prisma.codeRequest.findUnique({ where: { id }, include: { ...include, document: true } });
    if (!r || !r.document) throw fail(404, "الطلب غير موجود", "Request not found");
    if (!r.files.length) throw fail(400, "لا توجد ملفات للأرشفة", "There are no files to archive");
    const doc = r.document;
    await ensureUniqueReference(doc.code);
    const a: any = r.archiveData || {};
    const folder = r.folderId ? await prisma.archiveFolder.findFirst({ where: { id: r.folderId, deletedAt: null } }) : null;
    if (r.confidential && !folder) throw fail(400, "مجلد صاحب الطلب لم يعد موجودا", "The requester's folder no longer exists");
    const dc = r.confidential ? null : await dcFolder();
    const letterDate = a.letterDate ? new Date(a.letterDate) : new Date();
    const base = {
      mailType: a.mailType === "INCOMING" ? "INCOMING" as const : "OUTGOING" as const,
      party: a.party || r.department.name,
      referenceNumber: doc.code,
      subject: a.subject || r.title,
      notes: a.notes || null,
      letterDate: isNaN(letterDate.getTime()) ? new Date() : letterDate,
      documentInfo: r.documentType.name,
      fileName: doc.code,
      confidential: r.confidential,
      viewerIds: r.confidential ? [...new Set([r.requestedById, actorId, ...(r.decidedById ? [r.decidedById] : [])])] : [],
      codeRequestId: r.id,
      createdById: r.requestedById,
    };
    const stored = await prisma.flowFile.findMany({ where: { id: { in: r.files.map(f => f.id) } }, select: { id: true, storedName: true } });
    const storedOf = new Map(stored.map(s => [s.id, s.storedName]));
    // Each record gets its own copy of the files.
    const written: string[] = [];
    const filesFor = () => r.files.map(f => {
      const storedName = copyStored(storedOf.get(f.id)!);
      written.push(storedName);
      return { originalName: f.originalName, storedName, mimeType: f.mimeType, size: f.size, uploadedById: f.uploadedBy.id };
    });
    try {
      const { main, copy } = await prisma.$transaction(async tx => {
        const claimed = await tx.codeRequest.updateMany({ where: { id: r.id, stage: from }, data: { stage: "DONE", status: "APPROVED" } });
        if (!claimed.count) throw fail(409, "تغيّرت حالة الطلب، حدّث الصفحة", "The request has changed, refresh the page");
        const main = folder ? await tx.archiveRecord.create({ data: { ...base, folderId: folder.id, files: { create: filesFor() } } }) : null;
        const copy = dc ? await tx.archiveRecord.create({ data: { ...base, folderId: dc.id, copyOfId: main?.id ?? null, files: { create: filesFor() } } }) : null;
        const owner = main ?? copy!;
        await tx.document.update({ where: { id: doc.id }, data: { status: "ACTIVE", archiveRecordId: owner.id } });
        await tx.codeRequest.update({ where: { id: r.id }, data: { recordId: main?.id ?? null, dcRecordId: copy?.id ?? null } });
        return { main, copy };
      });
      indexer.indexNewFiles();
      for (const [rec, f] of [[main, folder], [copy, dc]] as const) {
        if (rec && f) await log(actorId, "RECORD_CREATE", "record", rec.id, f.ownerId, { referenceNumber: rec.referenceNumber, subject: rec.subject, folder: f.name, from: "workflow", confidential: rec.confidential });
      }
      await step(r.id, actorId, "ARCHIVE", "DONE", [folder?.name, dc?.name].filter(Boolean).join(" + "));
    } catch (e) {
      for (const s of written) fs.promises.unlink(path.join(UPLOAD_ROOT, s)).catch(() => {});
      throw e;
    }
  };
}
