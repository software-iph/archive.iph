import { useEffect, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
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
const PERM_LABEL: [string, string][] = [['canView', 'عرض'], ['canAdd', 'إضافة'], ['canEdit', 'تعديل'], ['canDelete', 'حذف']];

const showValue = (field: string, v: any) => (v == null || v === '' ? '(فارغ)' : field === 'mailType' ? MAIL_TYPE_LABEL[v] || v : String(v));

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
              <li key={k}>{FIELD_LABEL[k] || k}: <span className="line-through text-rose-600">{showValue(k, c.from)}</span> ← <span className="text-emerald-700">{showValue(k, c.to)}</span></li>
            ))}
          </ul>
        </div>
      );
    case 'RECORD_CREATE':
      return <span dir="auto">{d.referenceNumber} — {d.subject}{d.folder ? ` (في: ${d.folder})` : ''}{d.files?.length ? ` — ${d.files.length} ملف` : ''}</span>;
    case 'RECORD_DELETE':
      return <span dir="auto">{d.referenceNumber} — {d.subject}</span>;
    case 'FILE_UPLOAD':
      return <span dir="auto">{d.referenceNumber}: {(d.files || []).join('، ')}</span>;
    case 'FILE_VIEW': case 'FILE_DOWNLOAD': case 'FILE_DELETE':
      return <span dir="auto">{d.referenceNumber}: {d.file}</span>;
    case 'FOLDER_CREATE': case 'FOLDER_DELETE':
      return <span>{d.name}</span>;
    case 'FOLDER_RENAME':
      return <span>{d.from} ← {d.to}</span>;
    case 'PERMISSION_SET':
      return <span dir="auto">{d.user}: {PERM_LABEL.filter(([k]) => d[k]).map(([, l]) => l).join('، ')}</span>;
    case 'PERMISSION_REMOVE':
      return <span dir="auto">{d.user}</span>;
    case 'USER_CREATE': case 'USER_UPDATE': case 'USER_DISABLE': case 'USER_ENABLE': case 'LOGIN':
      return <span dir="auto">{d.name ? `${d.name} — ` : ''}{d.email}{d.password ? ' (تغيير كلمة المرور)' : ''}</span>;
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
      .catch(async err => setError(await errorText(err, 'تعذر تحميل سجل العمليات')));
  }, [page, filters]);

  const setFilter = (k: keyof typeof filters) => (e: { target: { value: string } }) => { setPage(1); setFilters({ ...filters, [k]: e.target.value }); };
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div dir="rtl" className="max-w-6xl mx-auto px-3 sm:px-4 py-5 sm:py-6">
      <Link to="/" className="inline-flex items-center gap-1 text-sm font-medium text-seal-text hover:text-ink hover:underline underline-offset-4 mb-5 min-h-8"><ArrowRight className="w-4 h-4" aria-hidden="true" /> العودة إلى الأرشيف</Link>
      <h1 className="register-title text-2xl sm:text-3xl">سجل العمليات</h1>
      <p className="text-sm text-text-muted mt-2 mb-5 sm:mb-6">كل عملية في الأرشيف: من قام بها ومتى. لا يمكن تعديل هذا السجل أو حذفه.</p>

      <div className="sheet !rounded-b-none !shadow-none border-b-0 p-4 sm:p-5 grid grid-cols-2 md:grid-cols-3 gap-3">
        <select className={`${inputClass} col-span-2 md:col-span-1`} value={filters.action} onChange={setFilter('action')} aria-label="نوع العملية">
          <option value="">كل العمليات</option>
          {Object.entries(ACTION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <DateInput value={filters.from} onChange={v => setFilters({ ...filters, from: v })} ariaLabel="من تاريخ" />
        <DateInput value={filters.to} onChange={v => setFilters({ ...filters, to: v })} ariaLabel="إلى تاريخ" />
      </div>

      {error && <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-sm">{error}</div>}

      <div className="sheet !rounded-t-none overflow-hidden">
        {/* Phones: one entry per operation */}
        <ul className="md:hidden divide-y divide-rule border-t border-rule-strong" aria-label="العمليات">
          {items.length === 0 ? (
            <li className="p-10 text-center text-text-muted">لا توجد عمليات</li>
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
              <th className="p-3 text-right w-44">الوقت</th>
              <th className="p-3 text-right w-44">المستخدم</th>
              <th className="p-3 text-right w-40">العملية</th>
              <th className="p-3 text-right">التفاصيل</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.length === 0 ? (
              <tr><td colSpan={4} className="p-10 text-center text-slate-400">لا توجد عمليات</td></tr>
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
          <span className="tabular-nums">{total} عملية</span>
          {pages > 1 && (
            <div className="flex items-center gap-2">
              <button className={secondaryBtn} disabled={page <= 1} onClick={() => setPage(page - 1)}>السابق</button>
              <span className="tabular-nums">{page} / {pages}</span>
              <button className={secondaryBtn} disabled={page >= pages} onClick={() => setPage(page + 1)}>التالي</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ArchiveLog;
