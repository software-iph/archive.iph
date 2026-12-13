import { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { Check, CheckCircle2, ClipboardCheck, Clock, Copy, Undo2, X, XCircle } from 'lucide-react';
import { apiError, currentUser } from '../../api';
import { t, locale } from '../../i18n';

type Status = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
type CodeRequest = {
  id: number;
  kind: 'NEW' | 'MAJOR' | 'MINOR';
  title: string;
  note: string | null;
  reason: string | null;
  status: Status;
  createdAt: string;
  decidedAt: string | null;
  documentType: { id: number; name: string; code: string };
  tGroup: { id: number; name: string; value: number };
  department: { id: number; name: string; shortcut: string };
  requestedBy: { id: number; name: string | null; email: string };
  decidedBy: { id: number; name: string | null; email: string } | null;
  document: { id: number; code: string; title: string } | null;
  sourceDocument: { id: number; code: string } | null;
};

const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
const changed = () => window.dispatchEvent(new Event('code-requests-changed'));
const when = (iso: string) => new Date(iso).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });

const STATUS: Record<Status, { label: string; cls: string; icon: typeof Clock }> = {
  PENDING: { label: t('بانتظار الاعتماد', 'Waiting'), cls: 'bg-amber-50 text-amber-800 ring-amber-200', icon: Clock },
  APPROVED: { label: t('معتمد', 'Approved'), cls: 'bg-emerald-50 text-emerald-800 ring-emerald-200', icon: CheckCircle2 },
  REJECTED: { label: t('مرفوض', 'Rejected'), cls: 'bg-rose-50 text-rose-800 ring-rose-200', icon: XCircle },
  CANCELLED: { label: t('مسحوب', 'Withdrawn'), cls: 'bg-slate-100 text-slate-600 ring-slate-200', icon: Undo2 },
};

// Codes asked for at a T level the person may not publish. The main admin approves or rejects them;
// everyone else follows their own requests here.
const Requests = () => {
  const me = currentUser();
  const isApprover = me?.role === 'ADMIN';
  const [items, setItems] = useState<CodeRequest[] | null>(null);
  const [tab, setTab] = useState<'pending' | 'all'>('pending');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<number | null>(null);
  const [rejecting, setRejecting] = useState<{ id: number; reason: string } | null>(null);
  const [copied, setCopied] = useState<number | null>(null);

  const load = async () => {
    try {
      const r = await axios.get('/api/code-requests', { ...auth(), params: isApprover ? { scope: 'review' } : {} });
      setItems(r.data);
    } catch (err) {
      setError(apiError(err, t('تعذر تحميل الطلبات', 'Could not load the requests')));
      setItems([]);
    }
  };
  useEffect(() => { load(); }, []);

  const pending = useMemo(() => (items || []).filter(r => r.status === 'PENDING'), [items]);
  const shown = tab === 'pending' ? pending : items || [];

  const act = async (id: number, action: 'approve' | 'reject' | 'cancel', body: object = {}) => {
    setBusy(id);
    setError('');
    try {
      await axios.post(`/api/code-requests/${id}/${action}`, body, auth());
      setRejecting(null);
      await load();
      changed();
    } catch (err) {
      setError(apiError(err, t('تعذر تنفيذ العملية', 'Could not complete the action')));
      await load();
    } finally {
      setBusy(null);
    }
  };

  const copy = async (r: CodeRequest) => {
    if (!r.document) return;
    try { await navigator.clipboard.writeText(r.document.code); setCopied(r.id); setTimeout(() => setCopied(null), 2000); } catch { /* selectable */ }
  };

  const kindText = (r: CodeRequest) =>
    r.kind === 'NEW' ? t('رمز جديد', 'New code')
      : r.kind === 'MAJOR' ? t(`إصدار رئيسي من ${r.sourceDocument?.code || ''}`, `Major version of ${r.sourceDocument?.code || ''}`)
        : t(`مراجعة فرعية من ${r.sourceDocument?.code || ''}`, `Minor revision of ${r.sourceDocument?.code || ''}`);

  const tabBtn = (key: 'pending' | 'all', label: string, count?: number) => (
    <button type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
      className={`inline-flex items-center gap-2 h-10 px-4 rounded-xl text-sm font-semibold transition-colors ${
        tab === key ? 'bg-ink text-white' : 'text-text-muted hover:bg-iph-gold-cream hover:text-ink'}`}>
      {label}
      {count !== undefined && <span className={`min-w-5 h-5 px-1.5 rounded-full text-[11px] leading-5 tabular-nums ${tab === key ? 'bg-iph-gold-base text-iph-burgundy-active' : 'bg-rule text-text-muted'}`}>{count}</span>}
    </button>
  );

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1 className="page-title">{t('طلبات الاعتماد', 'Approvals')}</h1>
          <p className="page-lead">{isApprover
            ? t('رموز طلبها مستخدمون لمستويات T لا ينشرونها مباشرة. عند الاعتماد يُنشأ الرمز باسم صاحب الطلب.', 'Codes requested at T levels the person does not publish directly. Approving makes the code in the requester’s name.')
            : t('طلباتك لرموز تحتاج اعتماد مدير النظام، وحالة كل طلب.', 'Your requests for codes that need the main admin’s approval, and where each one stands.')}</p>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-1.5 mb-5" role="tablist">
        {tabBtn('pending', isApprover ? t('بانتظار اعتمادي', 'Waiting for me') : t('قيد الانتظار', 'Waiting'), pending.length)}
        {tabBtn('all', t('كل الطلبات', 'All requests'), items?.length)}
      </div>

      {error && <div className="mb-4 p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-sm" role="alert">{error}</div>}

      {items === null ? (
        <p className="text-center text-text-muted py-16">{t('جار التحميل...', 'Loading...')}</p>
      ) : shown.length === 0 ? (
        <div className="sheet py-16 px-6 text-center">
          <span className="mx-auto mb-4 h-14 w-14 rounded-2xl bg-iph-gold-cream ring-1 ring-iph-gold-light flex items-center justify-center">
            <ClipboardCheck className="w-6 h-6 text-seal-text" aria-hidden="true" />
          </span>
          <p className="text-base font-semibold text-slate-700">{tab === 'pending' ? t('لا توجد طلبات بانتظار الاعتماد', 'Nothing is waiting for approval') : t('لا توجد طلبات بعد', 'No requests yet')}</p>
          {!isApprover && <p className="text-sm text-slate-500 mt-1">{t('يُنشأ الطلب من «إنشاء رمز» عند اختيار نوع من مستوى T يحتاج اعتمادا.', 'A request is made from “Generate code” when you pick a type at a T level that needs approval.')}</p>}
        </div>
      ) : (
        <ul className="space-y-3">
          {shown.map(r => {
            const st = STATUS[r.status];
            const Icon = st.icon;
            return (
              <li key={r.id} className="sheet p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="code-mono font-bold px-2 py-0.5 rounded-md bg-ink text-iph-gold-light">T{r.tGroup.value}</span>
                      <span className="font-semibold text-seal-text">{r.tGroup.name}</span>
                      <span className="text-text-muted">·</span>
                      <span className="text-text-muted" dir="auto">{kindText(r)}</span>
                    </div>
                    <p className="mt-2 text-base font-semibold text-ink leading-snug" dir="auto">{r.title}</p>
                    <p className="mt-1 text-sm text-text-muted">
                      {r.documentType.name} <span className="code-mono">({r.documentType.code})</span> · {r.department.name} <span className="code-mono">({r.department.shortcut})</span>
                    </p>
                  </div>
                  <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold ring-1 ring-inset whitespace-nowrap ${st.cls}`}>
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />{st.label}
                  </span>
                </div>

                <dl className="mt-3 grid sm:grid-cols-2 gap-x-6 gap-y-1 text-xs text-text-muted">
                  <div><dt className="inline">{t('الطلب: ', 'Requested: ')}</dt><dd className="inline">{isApprover && <b className="text-ink font-semibold">{r.requestedBy.name || r.requestedBy.email} · </b>}{when(r.createdAt)}</dd></div>
                  {r.decidedAt && r.status !== 'PENDING' && (
                    <div><dt className="inline">{r.status === 'CANCELLED' ? t('سُحب: ', 'Withdrawn: ') : t('القرار: ', 'Decided: ')}</dt>
                      <dd className="inline">{r.decidedBy && <b className="text-ink font-semibold">{r.decidedBy.name || r.decidedBy.email} · </b>}{when(r.decidedAt)}</dd></div>
                  )}
                </dl>

                {r.note && (
                  <p className="mt-3 text-sm bg-iph-gold-cream border border-iph-gold-light/70 rounded-lg px-3 py-2" dir="auto">
                    <span className="block text-xs font-semibold text-seal-text mb-0.5">{t('ملاحظة صاحب الطلب', 'Requester’s note')}</span>{r.note}
                  </p>
                )}
                {r.status === 'REJECTED' && r.reason && (
                  <p className="mt-3 text-sm bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 text-rose-900" dir="auto">
                    <span className="block text-xs font-semibold mb-0.5">{t('سبب الرفض', 'Reason')}</span>{r.reason}
                  </p>
                )}

                {r.status === 'APPROVED' && r.document && (
                  <div className="mt-3 flex items-center gap-2 rounded-xl bg-emerald-50 ring-1 ring-emerald-200 px-3 py-2">
                    <span className="code-mono text-sm sm:text-base text-emerald-900 break-all select-all flex-1" dir="ltr">{r.document.code}</span>
                    <button type="button" onClick={() => copy(r)} className="icon-btn !w-9 !h-9 shrink-0" title={t('نسخ الرمز', 'Copy code')} aria-label={t('نسخ الرمز', 'Copy code')}>
                      {copied === r.id ? <Check className="w-4 h-4 text-emerald-700" /> : <Copy className="w-4 h-4" />}
                    </button>
                  </div>
                )}

                {r.status === 'PENDING' && isApprover && (
                  rejecting?.id === r.id ? (
                    <div className="mt-4 space-y-2">
                      <label htmlFor={`reason-${r.id}`} className="label">{t('سبب الرفض (يظهر لصاحب الطلب)', 'Reason (shown to the requester)')}</label>
                      <textarea id={`reason-${r.id}`} className="field !min-h-20" rows={2} maxLength={500} autoFocus
                        value={rejecting.reason} onChange={e => setRejecting({ id: r.id, reason: e.target.value })} />
                      <div className="flex flex-col-reverse sm:flex-row gap-2 sm:justify-end">
                        <button type="button" className="btn btn-quiet" onClick={() => setRejecting(null)} disabled={busy === r.id}>{t('إلغاء', 'Cancel')}</button>
                        <button type="button" className="btn btn-danger" disabled={busy === r.id}
                          onClick={() => act(r.id, 'reject', { reason: rejecting.reason })}>
                          <X className="w-4 h-4" aria-hidden="true" />{busy === r.id ? t('جار الرفض...', 'Rejecting...') : t('تأكيد الرفض', 'Confirm rejection')}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-4 flex flex-col-reverse sm:flex-row gap-2 sm:justify-end">
                      <button type="button" className="btn btn-quiet" onClick={() => setRejecting({ id: r.id, reason: '' })} disabled={busy === r.id}>
                        <X className="w-4 h-4" aria-hidden="true" />{t('رفض', 'Reject')}
                      </button>
                      <button type="button" className="btn btn-success sm:min-w-40" onClick={() => act(r.id, 'approve')} disabled={busy === r.id}>
                        <Check className="w-4 h-4" aria-hidden="true" />{busy === r.id ? t('جار الاعتماد...', 'Approving...') : t('اعتماد وإنشاء الرمز', 'Approve & make the code')}
                      </button>
                    </div>
                  )
                )}

                {r.status === 'PENDING' && !isApprover && r.requestedBy.id === me?.id && (
                  <div className="mt-4 flex sm:justify-end">
                    <button type="button" className="btn btn-quiet" onClick={() => act(r.id, 'cancel')} disabled={busy === r.id}>
                      <Undo2 className="w-4 h-4" aria-hidden="true" />{t('سحب الطلب', 'Withdraw')}
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

export default Requests;
