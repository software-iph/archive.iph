import { useEffect, useState } from 'react';
import axios from 'axios';
import { t, isAr } from '../../i18n';
import DateInput from './DateInput';
import {
  API, auth, ACTION_LABEL, FIELD_LABEL, MAIL_TYPE_LABEL, errorText, formatDateTime, inputClass, personName, secondaryBtn,
} from './archiveApi';

type LogItem = {
  id: number;
  action: string;
  entityType: string;
  entityId: number | null;
  details: any;
  createdAt: string;
  user: { id: number; name: string | null; email: string } | null;
};

const PAGE_SIZE = 100;
// "from → to": the arrow points along the reading direction.
const ARROW = isAr ? '←' : '→';
const PERM_LABEL: [string, string][] = [
  ['canView', t('عرض', 'View')], ['canAdd', t('إضافة', 'Add')], ['canEdit', t('تعديل', 'Edit')], ['canDelete', t('حذف', 'Delete')],
];

const showValue = (field: string, v: any) => (v == null || v === '' ? t('(فارغ)', '(empty)') : field === 'mailType' ? MAIL_TYPE_LABEL[v] || v : String(v));

// Readable description of a log entry.
const describe = (l: LogItem) => {
  const d = l.details || {};
  switch (l.action) {
    case 'RECORD_UPDATE':
      return (
        <div>
          <div className="font-semibold" dir="auto">{d.referenceNumber}</div>
          <ul className="text-xs text-slate-600 mt-1 space-y-0.5">
            {Object.entries(d.changes || {}).map(([k, c]: [string, any]) => (
              <li key={k}>{FIELD_LABEL[k] || k}: <span className="line-through text-rose-600">{showValue(k, c.from)}</span> {ARROW} <span className="text-emerald-700">{showValue(k, c.to)}</span></li>
            ))}
          </ul>
        </div>
      );
    case 'RECORD_CREATE':
      return <span dir="auto">{d.referenceNumber} — {d.subject}{d.folder ? t(` (في: ${d.folder})`, ` (in: ${d.folder})`) : ''}{d.files?.length ? t(` — ${d.files.length} ملف`, ` — ${d.files.length} ${d.files.length === 1 ? 'file' : 'files'}`) : ''}</span>;
    case 'RECORD_DELETE':
      return <span dir="auto">{d.referenceNumber} — {d.subject}</span>;
    case 'FILE_UPLOAD':
      return <span dir="auto">{d.referenceNumber}: {(d.files || []).join(t('، ', ', '))}</span>;
    case 'FILE_VIEW': case 'FILE_DOWNLOAD': case 'FILE_DELETE':
      return <span dir="auto">{d.referenceNumber}: {d.file}</span>;
    case 'FOLDER_CREATE': case 'FOLDER_DELETE':
      return <span>{d.name}</span>;
    case 'FOLDER_RENAME':
      return <span>{d.from} {ARROW} {d.to}</span>;
    case 'PERMISSION_SET':
      return <span dir="auto">{d.user}: {PERM_LABEL.filter(([k]) => d[k]).map(([, l]) => l).join(t('، ', ', '))}</span>;
    case 'PERMISSION_REMOVE':
      return <span dir="auto">{d.user}</span>;
    case 'USER_CREATE': case 'USER_UPDATE': case 'USER_DISABLE': case 'USER_ENABLE': case 'LOGIN':
      return <span dir="auto">{d.name ? `${d.name} — ` : ''}{d.email}{d.password ? t(' (تغيير كلمة المرور)', ' (password changed)') : ''}</span>;
    default:
      return <span className="text-xs text-slate-500">{JSON.stringify(d)}</span>;
  }
};

const ArchiveLog = () => {
  const [items, setItems] = useState<LogItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ action: '', from: '', to: '' });
  const [error, setError] = useState('');

  useEffect(() => {
    const params = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE) });
    Object.entries(filters).forEach(([k, v]) => { if (v) params.set(k, v); });
    axios.get(`${API}/logs?${params}`, auth())
      .then(r => { setItems(r.data.items); setTotal(r.data.total); setError(''); })
      .catch(async err => setError(await errorText(err, t('تعذر تحميل سجل العمليات', 'Could not load the activity log'))));
  }, [page, filters]);

  const setFilter = (k: keyof typeof filters) => (e: { target: { value: string } }) => { setPage(1); setFilters({ ...filters, [k]: e.target.value }); };
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">{t('سجل العمليات', 'Activity log')}</h1>
          <p className="page-lead">{t('كل عملية في الأرشيف: من قام بها ومتى. لا يمكن تعديل هذا السجل أو حذفه.', 'Every action in the archive: who did it and when. This log cannot be edited or deleted.')}</p>
        </div>
      </div>

      <div className="sheet !rounded-b-none !shadow-none border-b-0 p-4 sm:p-5 grid grid-cols-2 md:grid-cols-3 gap-3">
        <select className={`${inputClass} col-span-2 md:col-span-1`} value={filters.action} onChange={setFilter('action')} aria-label={t('نوع العملية', 'Action type')}>
          <option value="">{t('كل العمليات', 'All actions')}</option>
          {Object.entries(ACTION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <DateInput value={filters.from} onChange={v => setFilters({ ...filters, from: v })} ariaLabel={t('من تاريخ', 'From date')} />
        <DateInput value={filters.to} onChange={v => setFilters({ ...filters, to: v })} ariaLabel={t('إلى تاريخ', 'To date')} />
      </div>

      {error && <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-sm">{error}</div>}

      <div className="sheet !rounded-t-none overflow-hidden">
        {/* Phones: one entry per operation */}
        <ul className="md:hidden divide-y divide-rule border-t border-rule-strong" aria-label={t('العمليات', 'Actions')}>
          {items.length === 0 ? (
            <li className="p-10 text-center text-text-muted">{t('لا توجد عمليات', 'No actions')}</li>
          ) : items.map(l => (
            <li key={l.id} className="px-4 py-3">
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-semibold text-ink">{ACTION_LABEL[l.action] || l.action}</span>
                <span className="text-xs text-text-muted tabular-nums whitespace-nowrap">{formatDateTime(l.createdAt)}</span>
              </div>
              <p className="text-xs text-seal-text mt-0.5">{personName(l.user)}</p>
              <div className="text-sm text-text mt-1 break-words">{describe(l)}</div>
            </li>
          ))}
        </ul>
        <div className="hidden md:block overflow-x-auto">
        <table className="ledger min-w-[800px]">
          <thead>
            <tr>
              <th className="p-3 text-start w-44">{t('الوقت', 'Time')}</th>
              <th className="p-3 text-start w-44">{t('المستخدم', 'User')}</th>
              <th className="p-3 text-start w-40">{t('العملية', 'Action')}</th>
              <th className="p-3 text-start">{t('التفاصيل', 'Details')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.length === 0 ? (
              <tr><td colSpan={4} className="p-10 text-center text-slate-400">{t('لا توجد عمليات', 'No actions')}</td></tr>
            ) : items.map(l => (
              <tr key={l.id} className="align-top">
                <td className="p-3 whitespace-nowrap text-slate-500 tabular-nums">{formatDateTime(l.createdAt)}</td>
                <td className="p-3">{personName(l.user)}</td>
                <td className="p-3 font-semibold text-slate-700">{ACTION_LABEL[l.action] || l.action}</td>
                <td className="p-3">{describe(l)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-t border-rule bg-paper/60 text-sm text-text-muted">
          <span className="tabular-nums">{t(`${total} عملية`, `${total} ${total === 1 ? 'action' : 'actions'}`)}</span>
          {pages > 1 && (
            <div className="flex items-center gap-2">
              <button className={secondaryBtn} disabled={page <= 1} onClick={() => setPage(page - 1)}>{t('السابق', 'Previous')}</button>
              <span className="tabular-nums">{page} / {pages}</span>
              <button className={secondaryBtn} disabled={page >= pages} onClick={() => setPage(page + 1)}>{t('التالي', 'Next')}</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ArchiveLog;
