// Notification board (لوحة الإشعارات): the bell in the top bar and the shared list items.
import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Archive, Bell, CheckCheck, CheckCircle2, Clock, Send, Undo2, XCircle, ArrowUpRight, type LucideIcon } from 'lucide-react';
import { t, isAr, locale } from '../i18n';

export type Notice = { id: number; kind: string; textAr: string; textEn: string; link: string | null; readAt: string | null; createdAt: string };

const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
export const NOTICES_CHANGED = 'notifications-changed';
const changed = () => window.dispatchEvent(new Event(NOTICES_CHANGED));

// What each kind looks like: waiting for you stands out; finished things are calm.
const KIND: Record<string, { icon: LucideIcon; cls: string; label: string }> = {
  WAITING: { icon: Clock, cls: 'bg-amber-50 text-amber-700 ring-amber-200', label: t('بانتظارك', 'Waiting for you') },
  SENT: { icon: Send, cls: 'bg-sky-50 text-sky-700 ring-sky-200', label: t('أرسلت', 'Sent') },
  PROGRESS: { icon: ArrowUpRight, cls: 'bg-sky-50 text-sky-700 ring-sky-200', label: t('تقدّم', 'Moved on') },
  APPROVED: { icon: CheckCircle2, cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200', label: t('اعتُمد', 'Approved') },
  ARCHIVED: { icon: Archive, cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200', label: t('أُرشف', 'Archived') },
  RETURNED: { icon: Undo2, cls: 'bg-rose-50 text-rose-700 ring-rose-200', label: t('أُعيد إليك', 'Returned') },
  REJECTED: { icon: XCircle, cls: 'bg-rose-50 text-rose-700 ring-rose-200', label: t('رُفض', 'Rejected') },
  WITHDRAWN: { icon: Undo2, cls: 'bg-slate-100 text-slate-600 ring-slate-200', label: t('سُحب', 'Withdrawn') },
};
export const kindOf = (k: string) => KIND[k] || { icon: Bell, cls: 'bg-slate-100 text-slate-600 ring-slate-200', label: '' };
export const KINDS = KIND;

// "5 min ago", "yesterday", or the date.
export const ago = (iso: string) => {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  if (s < 60) return t('الآن', 'just now');
  if (s < 3600) return rtf.format(-Math.round(s / 60), 'minute');
  if (s < 86400) return rtf.format(-Math.round(s / 3600), 'hour');
  if (s < 7 * 86400) return rtf.format(-Math.round(s / 86400), 'day');
  return new Date(iso).toLocaleDateString(locale, { dateStyle: 'medium' });
};

export const markRead = async (id?: number) => {
  await axios.post('/api/notifications/read', id ? { id } : {}, auth()).catch(() => {});
  changed();
};
export const loadNotices = async (params: Record<string, string | number> = {}) =>
  (await axios.get<Notice[]>('/api/notifications', { ...auth(), params })).data;

// Document codes stay left-to-right inside Arabic text.
const CODE = /(\(?L\d+-[A-Z0-9]+(?:-[A-Z0-9]+)*-\d+\.\d+\)?)/;
const withCodes = (text: string) => text.split(CODE).map((part, i) =>
  i % 2 ? <bdi key={i} dir="ltr" className="code-mono text-[0.92em] font-normal whitespace-nowrap">{part}</bdi> : part);

// One line of the board.
export const NoticeRow = ({ n, onOpen, compact }: { n: Notice; onOpen: (n: Notice) => void; compact?: boolean }) => {
  const k = kindOf(n.kind);
  const Icon = k.icon;
  const unread = !n.readAt;
  return (
    <button type="button" onClick={() => onOpen(n)}
      className={`w-full text-start flex items-start gap-3 ${compact ? 'px-4 py-3' : 'px-4 sm:px-5 py-4'} transition-colors hover:bg-iph-gold-cream/70 focus-visible:bg-iph-gold-cream/70 ${unread ? 'bg-iph-gold-cream/40' : ''}`}>
      <span className={`mt-0.5 h-8 w-8 shrink-0 rounded-full ring-1 ring-inset flex items-center justify-center ${k.cls}`}>
        <Icon className="w-4 h-4" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block text-sm leading-snug ${unread ? 'text-ink font-semibold' : 'text-slate-700'}`} dir="auto">{withCodes(isAr ? n.textAr : n.textEn)}</span>
        <span className="mt-1 flex items-center gap-2 text-xs text-text-muted">
          {!compact && k.label && <span className="font-semibold">{k.label}</span>}
          {!compact && k.label && <span aria-hidden="true">·</span>}
          <time dateTime={n.createdAt} title={new Date(n.createdAt).toLocaleString(locale)}>{ago(n.createdAt)}</time>
        </span>
      </span>
      {unread && <span className="mt-2 h-2.5 w-2.5 rounded-full bg-iph-burgundy shrink-0" aria-label={t('غير مقروء', 'Unread')} />}
    </button>
  );
};

// Unread count, refreshed every minute, on page change and after any workflow action.
export const useUnreadCount = () => {
  const [unread, setUnread] = useState(0);
  const location = useLocation();
  useEffect(() => {
    const load = () => axios.get('/api/notifications/count', auth()).then(r => setUnread(r.data.unread)).catch(() => {});
    load();
    const timer = window.setInterval(load, 60_000);
    window.addEventListener(NOTICES_CHANGED, load);
    window.addEventListener('code-requests-changed', load);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener(NOTICES_CHANGED, load);
      window.removeEventListener('code-requests-changed', load);
    };
  }, [location.pathname]);
  return unread;
};

// The bell: a short list on tablets and computers; on phones it opens the board page.
export const NotificationBell = () => {
  const unread = useUnreadCount();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Notice[] | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => { setOpen(false); }, [location.pathname]);
  useEffect(() => {
    if (!open) return;
    loadNotices({ limit: 8 }).then(setItems).catch(() => setItems([]));
    const outside = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', outside); document.removeEventListener('keydown', esc); };
  }, [open, unread]);

  const openNotice = async (n: Notice) => {
    if (!n.readAt) await markRead(n.id);
    setOpen(false);
    if (n.link) navigate(n.link);
  };
  const label = unread ? t(`الإشعارات، ${unread} غير مقروءة`, `Notifications, ${unread} unread`) : t('الإشعارات', 'Notifications');

  return (
    <div className="relative" ref={box}>
      <button type="button" onClick={() => (window.matchMedia('(min-width: 768px)').matches ? setOpen(v => !v) : navigate('/notifications'))}
        className="relative h-10 w-10 inline-flex items-center justify-center rounded-lg text-iph-gold-light hover:text-white hover:bg-white/10 transition-colors"
        aria-label={label} title={label} aria-expanded={open} aria-haspopup="dialog">
        <Bell className="w-5 h-5" aria-hidden="true" />
        {unread > 0 && (
          <span className="absolute top-1 end-1 min-w-[18px] h-[18px] px-1 rounded-full bg-iph-gold-base text-iph-burgundy-active text-[10.5px] font-bold leading-[18px] text-center tabular-nums ring-2 ring-iph-burgundy">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div role="dialog" aria-label={t('الإشعارات', 'Notifications')}
          className="absolute end-0 mt-2 w-[380px] max-w-[calc(100vw-1.5rem)] rounded-xl bg-sheet text-text ring-1 ring-rule shadow-[0_18px_40px_-18px_rgba(48,10,21,0.55)] overflow-hidden fade-in z-50">
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-rule">
            <p className="font-bold text-ink">{t('الإشعارات', 'Notifications')}</p>
            {unread > 0 && (
              <button type="button" onClick={async () => { await markRead(); setItems(v => v?.map(x => ({ ...x, readAt: x.readAt || new Date().toISOString() })) || v); }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-seal-text hover:text-ink rounded px-1.5 py-1">
                <CheckCheck className="w-4 h-4" aria-hidden="true" />{t('تعليم الكل كمقروء', 'Mark all read')}
              </button>
            )}
          </div>
          <div className="max-h-[420px] overflow-y-auto divide-y divide-rule">
            {items === null ? (
              <p className="px-4 py-8 text-center text-sm text-text-muted">{t('جار التحميل...', 'Loading...')}</p>
            ) : items.length === 0 ? (
              <div className="px-4 py-10 text-center">
                <Bell className="w-6 h-6 mx-auto text-text-muted" aria-hidden="true" />
                <p className="mt-2 text-sm text-text-muted">{t('لا توجد إشعارات بعد', 'No notifications yet')}</p>
              </div>
            ) : items.map(n => <NoticeRow key={n.id} n={n} onOpen={openNotice} compact />)}
          </div>
          <Link to="/notifications" className="block text-center text-sm font-semibold text-ink py-3 border-t border-rule bg-paper/60 hover:bg-iph-gold-cream">
            {t('عرض لوحة الإشعارات', 'Open the notification board')}
          </Link>
        </div>
      )}
    </div>
  );
};
