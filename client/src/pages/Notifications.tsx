import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import { t, locale } from '../i18n';
import { KINDS, NOTICES_CHANGED, NoticeRow, loadNotices, markRead, type Notice } from '../components/notifications';

type Filter = 'all' | 'unread' | 'WAITING';

// Notification board: everything that happened to your requests, and what waits for you.
const Notifications = () => {
  const [items, setItems] = useState<Notice[] | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const navigate = useNavigate();

  const load = () => loadNotices({ limit: 200 }).then(setItems).catch(() => setItems([]));
  useEffect(() => {
    load();
    window.addEventListener(NOTICES_CHANGED, load);
    return () => window.removeEventListener(NOTICES_CHANGED, load);
  }, []);

  const unread = (items || []).filter(n => !n.readAt).length;
  const shown = useMemo(() => (items || []).filter(n =>
    filter === 'all' ? true : filter === 'unread' ? !n.readAt : n.kind === 'WAITING'), [items, filter]);

  // Group by day: today, yesterday, then dates.
  const groups = useMemo(() => {
    const out: { label: string; items: Notice[] }[] = [];
    const dayKey = (d: Date) => d.toDateString();
    const today = new Date();
    const yesterday = new Date(Date.now() - 86400000);
    for (const n of shown) {
      const d = new Date(n.createdAt);
      const label = dayKey(d) === dayKey(today) ? t('اليوم', 'Today') : dayKey(d) === dayKey(yesterday) ? t('أمس', 'Yesterday')
        : d.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
      const last = out[out.length - 1];
      if (last?.label === label) last.items.push(n); else out.push({ label, items: [n] });
    }
    return out;
  }, [shown]);

  const open = async (n: Notice) => {
    if (!n.readAt) await markRead(n.id);
    if (n.link) navigate(n.link); else load();
  };

  const tab = (key: Filter, label: string, count?: number) => (
    <button type="button" role="tab" aria-selected={filter === key} onClick={() => setFilter(key)}
      className={`inline-flex items-center gap-2 h-10 px-4 rounded-xl text-sm font-semibold transition-colors ${
        filter === key ? 'bg-ink text-white' : 'text-text-muted hover:bg-iph-gold-cream hover:text-ink'}`}>
      {label}
      {count !== undefined && <span className={`min-w-5 h-5 px-1.5 rounded-full text-[11px] leading-5 tabular-nums ${filter === key ? 'bg-iph-gold-base text-iph-burgundy-active' : 'bg-rule text-text-muted'}`}>{count}</span>}
    </button>
  );

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1 className="page-title">{t('لوحة الإشعارات', 'Notification board')}</h1>
          <p className="page-lead">{t('ما أرسلته، وما اعتُمد أو أُعيد أو رُفض، وما ينتظر إجراءك.', 'What you sent, what was approved, returned or rejected, and what waits for you.')}</p>
        </div>
        {unread > 0 && (
          <button type="button" className="btn btn-quiet self-start sm:self-auto" onClick={() => markRead().then(load)}>
            <CheckCheck className="w-4 h-4" aria-hidden="true" />{t('تعليم الكل كمقروء', 'Mark all read')}
          </button>
        )}
      </header>

      <div className="flex flex-wrap items-center gap-1.5 mb-5" role="tablist">
        {tab('all', t('الكل', 'All'), items?.length)}
        {tab('unread', t('غير المقروءة', 'Unread'), unread)}
        {tab('WAITING', KINDS.WAITING.label, (items || []).filter(n => n.kind === 'WAITING').length)}
      </div>

      {items === null ? (
        <p className="text-center text-text-muted py-16">{t('جار التحميل...', 'Loading...')}</p>
      ) : shown.length === 0 ? (
        <div className="sheet py-16 px-6 text-center">
          <span className="mx-auto mb-4 h-14 w-14 rounded-2xl bg-iph-gold-cream ring-1 ring-iph-gold-light flex items-center justify-center">
            <Bell className="w-6 h-6 text-seal-text" aria-hidden="true" />
          </span>
          <p className="text-base font-semibold text-slate-700">{filter === 'all' ? t('لا توجد إشعارات بعد', 'No notifications yet') : t('لا شيء هنا', 'Nothing here')}</p>
          <p className="text-sm text-slate-500 mt-1">{t('تظهر هنا رسائل مسار الاعتماد: الإرسال والاعتماد والإعادة والأرشفة.', 'Workflow messages appear here: sending, approval, returns and archiving.')}</p>
        </div>
      ) : (
        <div className="space-y-6">
          {groups.map(g => (
            <section key={g.label}>
              <h2 className="text-xs font-bold text-text-muted mb-2 px-1">{g.label}</h2>
              <div className="sheet divide-y divide-rule overflow-hidden">
                {g.items.map(n => <NoticeRow key={n.id} n={n} onOpen={open} />)}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
};

export default Notifications;
