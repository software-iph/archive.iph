import { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { Archive, FilePlus2, FileSearch, FileSpreadsheet, FolderPlus, Paperclip, Search, Settings } from 'lucide-react';
import FolderTree from './FolderTree';
import RecordForm from './RecordForm';
import RecordView from './RecordView';
import FolderSettings from './FolderSettings';
import DateInput from './DateInput';
import Modal from './Modal';
import {
  API, auth, MAIL_TYPE_LABEL, errorText, formatDate, inputClass, labelClass, personName, primaryBtn, secondaryBtn, stampClass,
  type ArchiveRecord, type ArchiveUser, type Folder,
} from './archiveApi';

const PAGE_SIZE = 50;

const ArchivePage = () => {
  const [folders, setFolders] = useState<Folder[]>([]);
  const [me, setMe] = useState({ isAdmin: false, isOwner: false });
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [includeSub, setIncludeSub] = useState(true);
  const [records, setRecords] = useState<ArchiveRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ q: '', mailType: '', from: '', to: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const [formFor, setFormFor] = useState<{ record?: ArchiveRecord } | null>(null);
  const [viewing, setViewing] = useState<ArchiveRecord | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [newRootOpen, setNewRootOpen] = useState(false);

  const selected = useMemo(() => folders.find(f => f.id === selectedId) || null, [folders, selectedId]);

  const loadFolders = useCallback(async (selectId?: number | null) => {
    try {
      const [f, m] = await Promise.all([axios.get(`${API}/folders`, auth()), axios.get(`${API}/me`, auth())]);
      setFolders(f.data);
      setMe(m.data);
      setSelectedId(prev => {
        const want = selectId !== undefined ? selectId : prev;
        if (want && f.data.some((x: Folder) => x.id === want)) return want;
        return f.data.find((x: Folder) => x.parentId === null)?.id ?? null;
      });
    } catch (err) {
      setError(await errorText(err, 'تعذر تحميل المجلدات'));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadRecords = useCallback(async () => {
    if (!selectedId) { setRecords([]); setTotal(0); return; }
    try {
      const params = new URLSearchParams({ folderId: String(selectedId), page: String(page), limit: String(PAGE_SIZE) });
      if (includeSub) params.set('recursive', '1');
      Object.entries(filters).forEach(([k, v]) => { if (v) params.set(k, v); });
      const res = await axios.get(`${API}/records?${params}`, auth());
      setRecords(res.data.items);
      setTotal(res.data.total);
      setError('');
    } catch (err) {
      setError(await errorText(err, 'تعذر تحميل السجلات'));
    }
  }, [selectedId, page, includeSub, filters]);

  useEffect(() => { loadFolders(); }, [loadFolders]);
  // Wait a moment after typing before searching.
  useEffect(() => {
    const t = setTimeout(loadRecords, 250);
    return () => clearTimeout(t);
  }, [loadRecords]);
  useEffect(() => { setPage(1); }, [selectedId, filters, includeSub]);

  const afterRecordChange = () => { loadRecords(); loadFolders(); };

  // Download the records that match the current folder, search and filters as an Excel file.
  const [exporting, setExporting] = useState(false);
  const exportExcel = async () => {
    if (!selectedId) return;
    setExporting(true);
    setError('');
    try {
      const params = new URLSearchParams({ folderId: String(selectedId) });
      if (includeSub) params.set('recursive', '1');
      Object.entries(filters).forEach(([k, v]) => { if (v) params.set(k, v); });
      const res = await axios.get(`${API}/records/export?${params}`, { ...auth(), responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `أرشيف_${selected?.name || 'السجلات'}_${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (err) {
      setError(await errorText(err, 'تعذر تصدير الملف'));
    } finally {
      setExporting(false);
    }
  };
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const setFilter = (k: keyof typeof filters) => (e: { target: { value: string } }) => setFilters({ ...filters, [k]: e.target.value });

  return (
    <div dir="rtl" className="max-w-[1400px] mx-auto px-4 sm:px-6 py-8">
      <div className="flex flex-wrap items-end gap-4 mb-7">
        <div className="flex-1 min-w-0">
          <p className="text-xs font-semibold text-seal-text mb-1">سجل البريد الرسمي</p>
          <h1 className="register-title text-3xl">أرشيف البريد</h1>
          <p className="text-sm text-text-muted mt-2">البريد الوارد والصادر مع ملفاته، مرتب في مجلدات.</p>
        </div>
        {me.isAdmin && <button className={primaryBtn} onClick={() => setNewRootOpen(true)}><FolderPlus className="w-4 h-4" /> مجلد رئيسي جديد</button>}
      </div>

      {error && <div className="mb-4 p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg text-sm" role="alert">{error}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-6">
        {/* Folder tree (right side in RTL) */}
        <aside className="sheet p-3 h-fit lg:sticky lg:top-24" aria-label="فهرس المجلدات">
          <div className="flex items-center justify-between px-2 pb-2.5 mb-2 border-b border-dashed border-rule-strong">
            <h2 className="font-serif text-base font-bold text-ink">فهرس المجلدات</h2>
            <span className="text-xs text-text-muted tabular-nums">{folders.length}</span>
          </div>
          {loading ? <p className="text-sm text-text-muted text-center py-6">جار التحميل...</p> : (
            <FolderTree folders={folders} selectedId={selectedId} onSelect={setSelectedId} />
          )}
        </aside>

        {/* Records */}
        <section className="min-w-0">
          {!selected ? (
            <div className="sheet p-14 text-center text-text-muted">
              <div className="w-16 h-16 mx-auto mb-4 rounded-full border-2 border-dashed border-rule-strong flex items-center justify-center text-seal">
                <Archive className="w-7 h-7" aria-hidden="true" />
              </div>
              {folders.length > 0 ? 'اختر مجلدا.' : me.isAdmin ? 'لا توجد مجلدات بعد. أنشئ مجلدا رئيسيا واختر مالكه.' : 'لم يتم منحك صلاحية على أي مجلد بعد.'}
            </div>
          ) : (
            <>
              <div className="sheet overflow-hidden">
              <div className="p-5 space-y-4 border-b border-rule">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <h2 className="font-serif text-xl font-bold text-ink truncate">{selected.name}</h2>
                    <p className="text-xs text-text-muted mt-0.5">المالك: <span className="text-text">{personName(selected.owner)}</span></p>
                  </div>
                  {selected.perms.add && (
                    <button className={primaryBtn} onClick={() => setFormFor({})}><FilePlus2 className="w-4 h-4" /> سجل جديد</button>
                  )}
                  <button className={secondaryBtn} onClick={exportExcel} disabled={exporting || total === 0} title="تنزيل السجلات الظاهرة (حسب البحث والفلاتر) كملف Excel">
                    <FileSpreadsheet className="w-4 h-4" aria-hidden="true" /> {exporting ? 'جار التصدير...' : 'تصدير Excel'}
                  </button>
                  {selected.perms.manage && (
                    <button className={secondaryBtn} onClick={() => setSettingsOpen(true)}><Settings className="w-4 h-4" /> إعدادات المجلد</button>
                  )}
                </div>

                <div className="grid grid-cols-2 md:grid-cols-[1fr_140px_170px_170px] gap-3">
                  <div className="relative col-span-2 md:col-span-1">
                    <Search className="w-4 h-4 absolute right-3 top-3.5 text-text-muted pointer-events-none" aria-hidden="true" />
                    <input className={`${inputClass} pr-9`} placeholder="بحث: الموضوع، الجهة، الرقم الإشاري، أو كلمة داخل الملف..." aria-label="بحث" value={filters.q} onChange={setFilter('q')} />
                  </div>
                  <select className={inputClass} value={filters.mailType} onChange={setFilter('mailType')} aria-label="نوع البريد">
                    <option value="">كل البريد</option>
                    <option value="INCOMING">وارد</option>
                    <option value="OUTGOING">صادر</option>
                  </select>
                  <DateInput value={filters.from} onChange={v => setFilters({ ...filters, from: v })} ariaLabel="من تاريخ" />
                  <DateInput value={filters.to} onChange={v => setFilters({ ...filters, to: v })} ariaLabel="إلى تاريخ" />
                </div>
                <label className="inline-flex items-center gap-2 text-sm text-text-muted min-h-8">
                  <input type="checkbox" className="w-4 h-4 accent-iph-burgundy" checked={includeSub} onChange={e => setIncludeSub(e.target.checked)} />
                  عرض سجلات المجلدات الفرعية أيضا
                </label>
              </div>

              <div className="overflow-x-auto">
                <table className="ledger min-w-[960px]">
                  <thead>
                    <tr>
                      <th className="!text-center">م</th>
                      <th>نوع البريد</th>
                      <th>الرقم الإشاري</th>
                      <th>الجهة</th>
                      <th>الموضوع</th>
                      <th>تاريخ الرسالة</th>
                      <th>اسم الملف</th>
                      <th>الملفات</th>
                      {includeSub && <th>المجلد</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {records.length === 0 ? (
                      <tr><td colSpan={9} className="!py-14 text-center text-text-muted">لا توجد سجلات في هذا المجلد</td></tr>
                    ) : records.map((r, i) => (
                      <tr
                        key={r.id}
                        className="cursor-pointer"
                        tabIndex={0}
                        onClick={() => setViewing(r)}
                        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setViewing(r); } }}
                        aria-label={`فتح السجل ${r.referenceNumber}`}
                      >
                        <td className="row-no">{(page - 1) * PAGE_SIZE + i + 1}</td>
                        <td><span className={stampClass(r.mailType)}>{MAIL_TYPE_LABEL[r.mailType]}</span></td>
                        <td className="font-semibold text-ink tabular-nums whitespace-nowrap" dir="auto">{r.referenceNumber}</td>
                        <td>{r.party}</td>
                        <td className="max-w-xs">
                          <span className="line-clamp-2">{r.subject}</span>
                          {r.foundInFile && (
                            <span className="inline-flex items-center gap-1 mt-1 text-[11px] font-semibold text-seal-text bg-iph-gold-cream border border-rule rounded px-1.5">
                              <FileSearch className="w-3 h-3" aria-hidden="true" /> وجدت الكلمة داخل الملف
                            </span>
                          )}
                        </td>
                        <td className="whitespace-nowrap tabular-nums text-text-muted">{formatDate(r.letterDate)}</td>
                        <td>{r.fileName}</td>
                        <td className="text-text-muted"><span className="inline-flex items-center gap-1 tabular-nums"><Paperclip className="w-3.5 h-3.5" aria-hidden="true" />{r.files.length}</span></td>
                        {includeSub && <td className="text-xs text-text-muted">{r.folder.name}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
                <div className="flex items-center justify-between px-5 py-3 border-t border-rule bg-paper/60 text-sm text-text-muted">
                  <span className="tabular-nums">{total} سجل</span>
                  {pages > 1 && (
                    <div className="flex items-center gap-2">
                      <button className={secondaryBtn} disabled={page <= 1} onClick={() => setPage(page - 1)}>السابق</button>
                      <span>{page} / {pages}</span>
                      <button className={secondaryBtn} disabled={page >= pages} onClick={() => setPage(page + 1)}>التالي</button>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </section>
      </div>

      {formFor && selected && (
        <RecordForm
          folder={formFor.record ? (folders.find(f => f.id === formFor.record!.folderId) || selected) : selected}
          record={formFor.record}
          onClose={() => setFormFor(null)}
          onSaved={rec => {
            setFormFor(null);
            if (formFor.record) setViewing({ ...rec, perms: formFor.record.perms });
            afterRecordChange();
          }}
        />
      )}

      {viewing && !formFor && (
        <RecordView
          record={viewing}
          onClose={() => setViewing(null)}
          onEdit={() => setFormFor({ record: viewing })}
          onChanged={rec => { setViewing(rec); afterRecordChange(); }}
        />
      )}

      {settingsOpen && selected && (
        <FolderSettings key={selected.id} folder={selected} isAdmin={me.isAdmin} onClose={() => setSettingsOpen(false)} onChanged={id => loadFolders(id)} />
      )}

      {newRootOpen && <NewRootFolder onClose={() => setNewRootOpen(false)} onCreated={id => { setNewRootOpen(false); loadFolders(id); }} />}
    </div>
  );
};

// Main admin: create a main folder and choose its owner.
const NewRootFolder = ({ onClose, onCreated }: { onClose: () => void; onCreated: (id: number) => void }) => {
  const [name, setName] = useState('');
  const [ownerId, setOwnerId] = useState('');
  const [users, setUsers] = useState<ArchiveUser[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    axios.get(`${API}/users`, auth()).then(r => setUsers(r.data)).catch(async err => setError(await errorText(err, 'تعذر تحميل المستخدمين')));
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const res = await axios.post(`${API}/folders`, { name, ownerId: Number(ownerId) }, auth());
      onCreated(res.data.id);
    } catch (err) {
      setError(await errorText(err, 'تعذر إنشاء المجلد'));
    }
  };

  return (
    <Modal title="مجلد رئيسي جديد" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className={labelClass} htmlFor="rname">اسم المجلد</label>
          <input id="rname" className={inputClass} required value={name} onChange={e => setName(e.target.value)} placeholder="مثال: مكتب رئيس مجلس الإدارة" />
        </div>
        <div>
          <label className={labelClass} htmlFor="rowner">مالك المجلد</label>
          <select id="rowner" className={inputClass} required value={ownerId} onChange={e => setOwnerId(e.target.value)}>
            <option value="" disabled>اختر المالك...</option>
            {users.filter(u => u.isActive).map(u => <option key={u.id} value={u.id}>{u.name || u.email} ({u.email})</option>)}
          </select>
          <p className="text-xs text-text-muted mt-1.5">المالك يدير هذا المجلد: ينشئ المجلدات الفرعية والمستخدمين ويمنح الصلاحيات.</p>
        </div>
        {error && <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-sm">{error}</div>}
        <div className="flex gap-3">
          <button type="submit" className={primaryBtn}>إنشاء</button>
          <button type="button" className={secondaryBtn} onClick={onClose}>إلغاء</button>
        </div>
      </form>
    </Modal>
  );
};

export default ArchivePage;
