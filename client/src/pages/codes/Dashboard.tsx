import { useEffect, useState, useMemo } from 'react';
import axios from 'axios';
import { Link, useNavigate } from 'react-router-dom';
import { Archive, FileText, Trash2, Pencil, Check, X, Copy, CheckCircle2, Key, Calendar, Search, Lock, Clock } from 'lucide-react';
import SearchableSelect from '../../components/SearchableSelect';
import { apiError } from '../../api';
import { t, locale } from '../../i18n';
import ArchiveLetter, { useArchiveFolders } from './ArchiveLetter';
import { stageLabel } from './flow';

const Dashboard = () => {
  const [documents, setDocuments] = useState<any[]>([]);
  const [editing, setEditing] = useState<any>(null);
  const [bumpModal, setBumpModal] = useState<{ id: number, type: 'major' | 'minor' } | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [bumpConfidential, setBumpConfidential] = useState(false);
  const navigate = useNavigate();
  const [archivingDoc, setArchivingDoc] = useState<any>(null);
  const { writable } = useArchiveFolders();
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const currentUser = JSON.parse(localStorage.getItem('user') || '{}');

  const fetchDocs = async () => {
    try {
      const res = await axios.get(`/api/documents`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      setDocuments(res.data);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    fetchDocs();
  }, []);

  const confirmBump = async () => {
    if (!bumpModal) return;
    try {
      const res = await axios.post(`/api/documents/${bumpModal.id}/bump-version`, { type: bumpModal.type, confidential: bumpConfidential }, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      setBumpModal(null);
      setBumpConfidential(false);
      // The new version is reserved and goes through its own workflow.
      window.dispatchEvent(new Event('code-requests-changed'));
      if (res.data?.request?.id) return navigate(`/codes/requests/${res.data.request.id}`);
      fetchDocs();
    } catch (err) {
      setBumpModal(null);
      alert(apiError(err, t('تعذّر إنشاء الإصدار الجديد.', 'Failed to create the new version.')));
    }
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm(t('هل أنت متأكد من حذف هذا المستند؟', 'Are you sure you want to delete this document?'))) return;
    try {
      await axios.delete(`/api/documents/${id}`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      fetchDocs();
    } catch (err) {
      alert(apiError(err, t('تعذّر حذف المستند.', 'Failed to delete the document.')));
    }
  };

  const handleUpdate = async () => {
    try {
      await axios.put(`/api/documents/${editing.id}`, { code: editing.code, title: editing.title }, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      setEditing(null);
      fetchDocs();
    } catch (err) {
      alert(apiError(err, t('تعذّر تحديث المستند.', 'Failed to update the document.')));
    }
  };

  const handleCopy = (id: number, code: string) => {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } else {
      const textArea = document.createElement("textarea");
      textArea.value = code;
      textArea.style.position = "fixed";
      document.body.appendChild(textArea);
      textArea.focus();
      textArea.select();
      try {
        document.execCommand('copy');
        setCopiedId(id);
        setTimeout(() => setCopiedId(null), 2000);
      } catch (err) {
        console.error('Fallback copy failed', err);
        alert(t('تعذّر النسخ تلقائياً. يرجى تحديد الرمز ونسخه يدوياً.', 'Could not copy automatically. Please select and copy manually.'));
      }
      document.body.removeChild(textArea);
    }
  };

  // Derived state for filtering
  const filteredDocs = useMemo(() => {
    return documents.filter(doc => {
      const q = search.trim().toLowerCase();
      const matchesSearch = q === '' || [doc.code, doc.title, doc.creator?.name, doc.creator?.email]
        .some(field => typeof field === 'string' && field.toLowerCase().includes(q));
      const matchesType = typeFilter === '' || doc.documentTypeId.toString() === typeFilter.toString();
      return matchesSearch && matchesType;
    });
  }, [documents, search, typeFilter]);

  // Derived state for stats
  const stats = useMemo(() => {
    const now = new Date();
    const today = now.toDateString();
    return {
      total: documents.length,
      thisMonth: documents.filter(d => {
        const c = new Date(d.createdAt);
        return c.getFullYear() === now.getFullYear() && c.getMonth() === now.getMonth();
      }).length,
      mine: documents.filter(d => d.creatorId === currentUser.id).length,
      today: documents.filter(d => new Date(d.createdAt).toDateString() === today).length
    };
  }, [documents, currentUser]);

  // Unique document types for the filter dropdown
  const uniqueDocTypes = useMemo(() => {
    const types = new Map();
    documents.forEach(d => {
      if (d.documentType) types.set(d.documentType.id, d.documentType.name);
    });
    return Array.from(types, ([value, label]) => ({ value, label }));
  }, [documents]);

  const isAdmin = currentUser?.role === 'ADMIN';
  const fmtDate = (d: string) => new Date(d).toLocaleDateString(locale, { year: 'numeric', month: 'short', day: 'numeric' });
  const statTiles = [
    ...(isAdmin ? [] : [{ label: t('هذا الشهر', 'This Month'), value: stats.thisMonth, icon: FileText }]),
    { label: t('مستنداتي', 'My Documents'), value: stats.mine, icon: Key },
    { label: t('أُنشئت اليوم', 'Generated Today'), value: stats.today, icon: Calendar },
  ];

  const rowActions = (doc: any) =>
    editing?.id === doc.id ? (
      <>
        <button onClick={handleUpdate} className="icon-btn icon-btn-ok" title={t('حفظ', 'Save')} aria-label={t('حفظ', 'Save')}><Check className="w-4 h-4" /></button>
        <button onClick={() => setEditing(null)} className="icon-btn icon-btn-danger" title={t('إلغاء', 'Cancel')} aria-label={t('إلغاء', 'Cancel')}><X className="w-4 h-4" /></button>
      </>
    ) : (
      <>
        {doc.status === 'VOID' ? (
          <span className="text-xs font-semibold text-slate-500 px-1.5">{t('ملغى', 'Cancelled')}</span>
        ) : doc.request && doc.status === 'DRAFT' ? (
          <Link to={`/codes/requests/${doc.request.id}`} className="inline-flex items-center gap-1 rounded-full bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200 px-2.5 py-1 text-xs font-bold hover:bg-amber-100">
            <Clock className="w-3.5 h-3.5" aria-hidden="true" />{stageLabel({ stage: doc.request.stage, reason: null })}
          </Link>
        ) : doc.archiveRecordId ? (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 px-1.5" title={t('مؤرشف', 'Archived')}>
            {doc.request?.confidential ? <Lock className="w-4 h-4" aria-hidden="true" /> : <Archive className="w-4 h-4" aria-hidden="true" />}{t('مؤرشف', 'Archived')}
          </span>
        ) : !doc.request && writable.length > 0 && (isAdmin || doc.creatorId === currentUser?.id) && (
          <button onClick={() => setArchivingDoc(doc)} className="btn btn-sm btn-quiet !px-2.5" title={t('أرشفة الرمز كرسالة في مجلدك', 'Archive the code as a letter in your folder')}>
            <Archive className="w-4 h-4" aria-hidden="true" />{t('أرشفة', 'Archive')}
          </button>
        )}
        {doc.status === 'ACTIVE' && <>
          <button onClick={() => setBumpModal({ id: doc.id, type: 'minor' })} className="btn btn-sm btn-quiet !px-2.5 code-mono" title={t('مراجعة فرعية (+0.1)', 'Minor revision (+0.1)')}>+R</button>
          <button onClick={() => setBumpModal({ id: doc.id, type: 'major' })} className="btn btn-sm !px-2.5 code-mono bg-iph-gold-cream text-seal-text ring-1 ring-iph-gold-light hover:bg-iph-gold-dark hover:text-white" title={t('إصدار رئيسي (+1.0)', 'Major version (+1.0)')}>+V</button>
        </>}
        {isAdmin && (
          <span className="reveal flex items-center">
            <span className="w-px h-5 bg-rule mx-1" aria-hidden="true" />
            <button onClick={() => setEditing({ id: doc.id, code: doc.code, title: doc.title })} className="icon-btn" title={t('تعديل المستند', 'Edit document')} aria-label={t('تعديل المستند', 'Edit document')}><Pencil className="w-4 h-4" /></button>
            <button onClick={() => handleDelete(doc.id)} className="icon-btn icon-btn-danger" title={t('حذف', 'Delete')} aria-label={t('حذف', 'Delete')}><Trash2 className="w-4 h-4" /></button>
          </span>
        )}
      </>
    );

  const copyButton = (doc: any) => (
    <button
      onClick={() => handleCopy(doc.id, doc.code)}
      className="icon-btn !w-8 !h-8 shrink-0"
      title={t('نسخ إلى الحافظة', 'Copy to clipboard')}
      aria-label={`${t('نسخ', 'Copy')} ${doc.code}`}
    >
      {copiedId === doc.id ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
    </button>
  );

  const emptyState = (
    <div className="py-16 px-6 text-center">
      <span className="mx-auto mb-4 h-14 w-14 rounded-2xl bg-iph-gold-cream ring-1 ring-iph-gold-light flex items-center justify-center">
        <FileText className="w-6 h-6 text-seal-text" aria-hidden="true" />
      </span>
      <p className="text-base font-semibold text-slate-700">{t('لا توجد مستندات', 'No documents found')}</p>
      <p className="text-sm text-slate-500 mt-1">{t('جرّب تعديل عوامل التصفية أو إنشاء رمز جديد.', 'Try adjusting your filters or generating a new code.')}</p>
    </div>
  );

  return (
    <div className="page relative">
      {/* --- BUMP MODAL --- */}
      {bumpModal && (
        <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-iph-burgundy-active/40 backdrop-blur-sm p-0 sm:p-4" role="dialog" aria-modal="true" aria-labelledby="bump-title">
          <div className="sheet fade-in w-full sm:max-w-md !rounded-b-none sm:!rounded-2xl p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:pb-6">
            <span className={`chip ${bumpModal.type === 'major' ? 'chip-gold' : ''}`}>{bumpModal.type === 'major' ? '+1.0' : '+0.1'}</span>
            <h3 id="bump-title" className="text-xl font-bold text-ink mt-3 mb-2">
              {bumpModal.type === 'major'
                ? t('تأكيد إنشاء إصدار رئيسي', 'Confirm Version Bump')
                : t('تأكيد إنشاء مراجعة فرعية', 'Confirm Revision Bump')}
            </h3>
            <p className="text-slate-600 mb-4 text-sm leading-relaxed">
              {bumpModal.type === 'major'
                ? t('يُحجز رمز الإصدار الرئيسي الجديد (+1.0) ويبدأ مسار اعتماده: ترفق المستند وترسله.', 'The new Major Version code (+1.0) is reserved and its workflow starts: you attach the document and send it.')
                : t('يُحجز رمز المراجعة الفرعية الجديدة (+0.1) ويبدأ مسار اعتمادها: ترفق المستند وترسله.', 'The new Minor Revision code (+0.1) is reserved and its workflow starts: you attach the document and send it.')}
            </p>
            <label className="flex items-start gap-3 rounded-xl border border-rule bg-paper/60 px-4 py-3 mb-6 cursor-pointer has-[:checked]:border-rose-300 has-[:checked]:bg-rose-50/60">
              <input type="checkbox" className="mt-1 h-4 w-4 accent-rose-700" checked={bumpConfidential} onChange={e => setBumpConfidential(e.target.checked)} />
              <span>
                <span className="flex items-center gap-1.5 font-semibold text-ink text-sm"><Lock className="w-4 h-4 text-rose-700" aria-hidden="true" />{t('مستند سري', 'Confidential document')}</span>
                <span className="block text-xs text-text-muted mt-0.5">{t('لا يمر بمراقبة الوثائق ويراه صاحب الطلب والمعتمِد فقط.', 'Skips Document Control; only the requester and the approver see it.')}</span>
              </span>
            </label>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <button onClick={() => setBumpModal(null)} className="btn btn-quiet">{t('إلغاء', 'Cancel')}</button>
              <button onClick={confirmBump} className="btn btn-primary">{t('تأكيد', 'Confirm')}</button>
            </div>
          </div>
        </div>
      )}

      <header className="page-head">
        <div>
          <h1 className="page-title">{t('لوحة المستندات', 'Document Dashboard')}</h1>
          <p className="page-lead">{t('إدارة جميع رموز المستندات المُنشأة وتصفيتها ومتابعتها.', 'Manage, filter, and track all generated system codes.')}</p>
        </div>
        {/* Key counts, read at a glance next to the title */}
        <dl className="sheet flex items-stretch overflow-hidden w-full sm:w-auto">
          {statTiles.map(({ label, value, icon: Icon }, i) => (
            <div key={label} className={`flex-1 sm:flex-none px-4 sm:px-5 py-2.5 sm:min-w-[7.5rem] ${i ? 'border-s border-rule' : ''}`}>
              <dt className="flex items-center gap-1.5 text-xs font-semibold text-text-muted whitespace-nowrap">
                <Icon className="w-3.5 h-3.5 text-seal-text" aria-hidden="true" />{label}
              </dt>
              <dd className="text-2xl font-bold text-ink tabular-nums leading-tight mt-0.5">{value}</dd>
            </div>
          ))}
        </dl>
      </header>

      {/* --- STATS --- */}
      <section className="sheet">
        {/* --- FILTER BAR --- */}
        <div className="p-3 sm:p-4 border-b border-rule flex flex-col sm:flex-row gap-3 justify-between items-stretch sm:items-center">
          <div className="relative w-full sm:w-96">
            <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
            <input
              type="search"
              aria-label={t('البحث في المستندات', 'Search documents')}
              placeholder={t('ابحث بالرمز أو العنوان أو المنشئ...', 'Search code, title or creator...')}
              className="field !ps-9"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
          <div className="flex items-center gap-3 w-full sm:w-auto">
            <span className="hidden sm:inline text-sm text-slate-500 tabular-nums whitespace-nowrap">{filteredDocs.length} {t('من', 'of')} {documents.length}</span>
            <div className="w-full sm:w-64 z-10">
              <SearchableSelect
                placeholder={t('جميع أنواع المستندات', 'All Document Types')}
                value={typeFilter}
                onChange={val => setTypeFilter(val as string)}
                options={[{ value: '', label: t('جميع أنواع المستندات', 'All Document Types') }, ...uniqueDocTypes]}
              />
            </div>
          </div>
        </div>

        {/* --- PHONE LIST --- */}
        <ul className="md:hidden divide-y divide-rule">
          {filteredDocs.length === 0 ? <li>{emptyState}</li> : filteredDocs.map(doc => (
            <li key={doc.id} className="p-4 group">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  {editing?.id === doc.id ? (
                    <div className="space-y-2">
                      <input aria-label={t('رمز المستند', 'Document code')} className="field field-sm code-mono" value={editing.code} onChange={e => setEditing({ ...editing, code: e.target.value })} />
                      <input aria-label={t('عنوان المستند', 'Document title')} className="field field-sm" value={editing.title || ''} onChange={e => setEditing({ ...editing, title: e.target.value })} placeholder={t('عنوان المستند', 'Document Title')} />
                    </div>
                  ) : (
                    <>
                      <p className={`code-mono text-[15px] break-all ${doc.status === 'VOID' ? 'text-slate-400 line-through' : 'text-ink'}`}>{doc.code}</p>
                      <p className="text-sm text-slate-700 mt-1">{doc.title}</p>
                    </>
                  )}
                </div>
                {editing?.id !== doc.id && copyButton(doc)}
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 mt-3 text-xs text-slate-500">
                {doc.documentType?.code && <span className="chip chip-ink">{doc.documentType.code}</span>}
                {doc.department?.shortcut && <span className="chip">{doc.department.shortcut}</span>}
                <span>{doc.creator?.name || doc.creator?.email}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{fmtDate(doc.createdAt)}</span>
              </div>
              <div className="flex items-center justify-end gap-1.5 mt-3">{rowActions(doc)}</div>
            </li>
          ))}
        </ul>

        {/* --- TABLE --- */}
        <div className="hidden md:block overflow-x-auto">
          <table className="ledger min-w-[1080px]">
            <thead>
              <tr>
                <th>{t('رمز المستند', 'Document Code')}</th>
                <th>{t('العنوان', 'Title')}</th>
                <th>{t('النوع', 'Type')}</th>
                <th>{t('الإدارة', 'Department')}</th>
                <th>{t('المنشئ', 'Creator')}</th>
                <th>{t('تاريخ الإنشاء', 'Date Generated')}</th>
                <th className="!text-end">{t('الإجراءات', 'Actions')}</th>
              </tr>
            </thead>
            <tbody>
              {filteredDocs.length === 0 ? (
                <tr><td colSpan={7} className="!p-0">{emptyState}</td></tr>
              ) : (
                filteredDocs.map(doc => (
                  <tr key={doc.id} className="group">
                    <td>
                      <div className="flex items-center gap-1.5">
                        {editing?.id === doc.id ? (
                          <input
                            aria-label={t('رمز المستند', 'Document code')}
                            className="field field-sm code-mono w-64"
                            value={editing.code}
                            onChange={e => setEditing({...editing, code: e.target.value})}
                          />
                        ) : (
                          <span className={`code-mono text-[13px] whitespace-nowrap ${doc.status === 'VOID' ? 'text-slate-400 line-through' : 'text-ink'}`}>{doc.code}</span>
                        )}
                        {copyButton(doc)}
                      </div>
                    </td>
                    <td>
                      {editing?.id === doc.id ? (
                        <input
                          aria-label={t('عنوان المستند', 'Document title')}
                          className="field field-sm"
                          value={editing.title || ''}
                          onChange={e => setEditing({...editing, title: e.target.value})}
                          placeholder={t('عنوان المستند', 'Document Title')}
                        />
                      ) : (
                        <span className="font-medium text-slate-800">{doc.title}</span>
                      )}
                    </td>
                    <td>
                      <div className="flex items-center gap-2">
                        <span className="chip chip-ink shrink-0">{doc.documentType?.code}</span>
                        <span className="text-slate-700 line-clamp-2 min-w-[7rem]" title={doc.documentType?.name}>{doc.documentType?.name}</span>
                      </div>
                    </td>
                    <td>
                      <div className="flex items-center gap-2">
                        <span className="chip shrink-0">{doc.department?.shortcut}</span>
                        <span className="text-slate-600 line-clamp-2 min-w-[7rem]" title={doc.department?.name}>{doc.department?.name}</span>
                      </div>
                    </td>
                    <td className="text-slate-600">{doc.creator?.name || doc.creator?.email}</td>
                    <td className="text-slate-500 whitespace-nowrap tabular-nums">{fmtDate(doc.createdAt)}</td>
                    <td>
                      <div className="flex items-center justify-end gap-1.5">{rowActions(doc)}</div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
      {archivingDoc && <ArchiveLetter doc={archivingDoc} onClose={() => setArchivingDoc(null)} onArchived={() => fetchDocs()} />}
    </div>
  );
};

export default Dashboard;
