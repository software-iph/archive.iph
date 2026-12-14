// Notification board (لوحة الإشعارات): short messages to a person about the workflow —
// "you sent ...", "... is waiting for your approval", "... was approved / returned / rejected / archived".
import type { Express, RequestHandler } from "express";
import type { PrismaClient } from "@prisma/client";

export type NotifyInput = { kind: string; textAr: string; textEn: string; link?: string | null; requestId?: number | null };
export type Notify = (userIds: number[], n: NotifyInput) => Promise<void>;

export function registerNotificationRoutes(app: Express, prisma: PrismaClient, authenticate: RequestHandler) {
  const notify: Notify = async (userIds, n) => {
    const ids = [...new Set(userIds.filter(Boolean))];
    if (!ids.length) return;
    await prisma.notification.createMany({
      data: ids.map(userId => ({ userId, kind: n.kind, textAr: n.textAr, textEn: n.textEn, link: n.link ?? null, requestId: n.requestId ?? null })),
    }).catch(e => console.error("notify failed", e));
  };

  // Latest notifications (unread=1: only unread). Older than 6 months are not shown.
  app.get("/api/notifications", authenticate, async (req: any, res, next) => {
    try {
      const since = new Date(Date.now() - 183 * 24 * 3600 * 1000);
      const take = Math.min(Number(req.query.limit) || 50, 200);
      res.json(await prisma.notification.findMany({
        where: { userId: req.user.id, createdAt: { gte: since }, ...(req.query.unread === "1" ? { readAt: null } : {}) },
        orderBy: { createdAt: "desc" },
        take,
      }));
    } catch (e) { next(e); }
  });

  app.get("/api/notifications/count", authenticate, async (req: any, res, next) => {
    try { res.json({ unread: await prisma.notification.count({ where: { userId: req.user.id, readAt: null } }) }); } catch (e) { next(e); }
  });

  // Mark as read: one ({ id }) or all.
  app.post("/api/notifications/read", authenticate, async (req: any, res, next) => {
    try {
      const id = Number(req.body?.id);
      await prisma.notification.updateMany({
        where: { userId: req.user.id, readAt: null, ...(id ? { id } : {}) },
        data: { readAt: new Date() },
      });
      res.json({ success: true });
    } catch (e) { next(e); }
  });

  return { notify };
}
