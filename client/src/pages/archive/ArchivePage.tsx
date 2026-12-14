import { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { Archive, ChevronDown, FilePlus2, FileSearch, FileSpreadsheet, FolderOpen, FolderPlus, Lock, Paperclip, Search, Settings } from 'lucide-react';
import FolderTree from './FolderTree';
import RecordForm from './RecordForm';
import RecordView from './RecordView';
import FolderSettings from './FolderSettings';
import DateInput from './DateInput';
import ExportDialog from './ExportDialog';
import Modal from './Modal';
import {
  API, auth, MAIL_TYPE_LABEL, errorText, formatDate, inputClass, labelClass, personName, primaryBtn, secondaryBtn, stampClass,
  type ArchiveRecord, type ArchiveUser, type Folder,
} from './archiveApi';
import { t, dir } from '../../i18n';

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
  // Phones: the folder list folds away under a "current folder" button.
  const [treeOpen, setTreeOpen] = useState(false);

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
      setError(await errorText(err, t('تعذر تحميل المجلدات', 'Could not load the folders')));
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
      setError(await errorText(err, t('تعذر تحميل السجلات', 'Could not load the records')));
    }
  }, [selectedId, page, includeSub, filters]);

  useEffect(() => { loadFolders(); }, [loadFolders]);
  // Wait a moment after typing before searching.
  useEffect(() => {
    const timer = setTimeout(loadRecords, 250);
    return () => clearTimeout(timer);
  }, [loadRecords]);
  useEffect(() => { setPage(1); }, [selectedId, filters, includeSub]);

  const afterRecordChange = () => { loadRecords(); loadFolders(); };

  const [exportOpen, setExportOpen] = useState(false);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const setFilter = (k: keyof typeof filters) => (e: { target: { value: string } }) => setFilters({ ...filters, [k]: e.target.value });

  return (
    <div dir={dir} className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">{t('أرشيف البريد', 'Mail archive')}</h1>
          <p className="page-lead">{t('البريد الوارد والصادر مع ملفاته، مرتب في مجلدات.', 'Incoming and outgoing mail with its files, sorted into folders.')}</p>
        </div>
        {me.isAdmin && <button className={`${primaryBtn} max-sm:w-full`} onClick={() => setNewRootOpen(true)}><FolderPlus className="w-4 h-4" /> {t('مجلد رئيسي جديد', 'New main folder')}</button>}
      </div>

      {error && <div className="mb-4 p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg text-sm" role="alert">{error}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-4 sm:gap-6">
        {/* Folder tree (start side: right in Arabic, left in English). On phones it folds away under the current folder's name. */}
        <aside className="sheet p-2 sm:p-3 h-fit lg:sticky lg:top-24" aria-label={t('فهرس المجلدات', 'Folder index')}>
          <button
            type="button"
            className="lg:hidden w-full flex items-center gap-3 min-h-12 px-2 rounded-lg text-start"
            onClick={() => setTreeOpen(v => !v)}
            aria-expanded={treeOpen}
            aria-controls="folder-tree"
          >
            <span className="w-9 h-9 shrink-0 rounded-lg bg-iph-gold-cream border border-rule flex items-center justify-center text-seal-text">
              <FolderOpen className="w-[18px] h-[18px]" aria-hidden="true" />
            </span>
            <span className="flex-1 min-w-0">
              <span className="block text-[11px] text-text-muted">{t(`المجلد (${folders.length})`, `Folder (${folders.length})`)}</span>
              <span className="block font-bold text-ink truncate">{selected ? selected.name : t('اختر مجلدا', 'Choose a folder')}</span>
            </span>
            <ChevronDown className={`w-5 h-5 text-text-muted transition-transform duration-200 ${treeOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
          </button>
          <div id="folder-tree" className={`${treeOpen ? 'block' : 'hidden'} lg:block max-lg:mt-2 max-lg:pt-2 max-lg:border-t max-lg:border-dashed max-lg:border-rule-strong`}>
            <div className="hidden lg:flex items-center justify-between px-2 pb-2.5 mb-2 border-b border-dashed border-rule-strong">
              <h2 className="font-serif text-base font-bold text-ink">{t('فهرس المجلدات', 'Folder index')}</h2>
              <span className="text-xs text-text-muted tabular-nums">{folders.length}</span>
            </div>
            {loading ? <p className="text-sm text-text-muted text-center py-6">{t('جار التحميل...', 'Loading...')}</p> : (
              <FolderTree folders={folders} selectedId={selectedId} onSelect={id => { setSelectedId(id); setTreeOpen(false); }} />
            )}
          </div>
        </aside>

        {/* Records */}
        <section className="min-w-0">
          {!selected ? (
            <div className="sheet px-6 py-12 sm:p-14 text-center text-text-muted">
              <div className="w-16 h-16 mx-auto mb-4 rounded-full border-2 border-dashed border-rule-strong flex items-center justify-center text-seal">
                <Archive className="w-7 h-7" aria-hidden="true" />
              </div>
              {folders.length > 0 ? t('اختر مجلدا.', 'Choose a folder.') : me.isAdmin ? t('لا توجد مجلدات بعد. أنشئ مجلدا رئيسيا واختر مالكه.', 'No folders yet. Create a main folder and choose its owner.') : t('لم يتم منحك صلاحية على أي مجلد بعد.', 'You have not been given permissions on any folder yet.')}
            </div>
          ) : (
            <>
              <div className="sheet overflow-hidden">
              <div className="p-4 sm:p-5 space-y-4 border-b border-rule">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="w-full sm:w-auto sm:flex-1 min-w-0">
                    <h2 className="font-serif text-xl font-bold text-ink truncate">{selected.name}</h2>
                    <p className="text-xs text-text-muted mt-0.5">{t('المالك:', 'Owner:')} <span className="text-text">{personName(selected.owner)}</span></p>
                  </div>
                  <div className="w-full sm:w-auto grid grid-cols-2 sm:flex sm:flex-wrap gap-2 sm:gap-3">
                    {selected.perms.add && (
                      <button className={`${primaryBtn} col-span-2`} onClick={() => setFormFor({})}><FilePlus2 className="w-4 h-4" /> {t('سجل جديد', 'New record')}</button>
                    )}
                    <button className={`${secondaryBtn} ${selected.perms.manage ? '' : 'col-span-2'}`} onClick={() => setExportOpen(true)}>
                      <FileSpreadsheet className="w-4 h-4" aria-hidden="true" /> {t('تصدير Excel', 'Export to Excel')}
                    </button>
                    {selected.perms.manage && (
                      <button className={secondaryBtn} onClick={() => setSettingsOpen(true)}><Settings className="w-4 h-4" /> {t('إعدادات المجلد', 'Folder settings')}</button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-[1fr_140px_170px_170px] gap-3">
                  <div className="relative col-span-2 md:col-span-1">
                    <Search className="w-4 h-4 absolute start-3 top-3.5 text-text-muted pointer-events-none" aria-hidden="true" />
                    <input className={`${inputClass} ps-9`} placeholder={t('بحث: الموضوع، الجهة، الرقم الإشاري، أو كلمة داخل الملف...', 'Search: subject, party, reference no., or a word inside the file...')} aria-label={t('بحث', 'Search')} value={filters.q} onChange={setFilter('q')} />
                  </div>
                  <select className={`${inputClass} col-span-2 md:col-span-1`} value={filters.mailType} onChange={setFilter('mailType')} aria-label={t('نوع البريد', 'Mail type')}>
                    <option value="">{t('كل البريد', 'All mail')}</option>
                    <option value="INCOMING">{t('وارد', 'Incoming')}</option>
                    <option value="OUTGOING">{t('صادر', 'Outgoing')}</option>
                  </select>
                  <DateInput value={filters.from} onChange={v => setFilters({ ...filters, from: v })} ariaLabel={t('من تاريخ', 'From date')} />
                  <DateInput value={filters.to} onChange={v => setFilters({ ...filters, to: v })} ariaLabel={t('إلى تاريخ', 'To date')} />
                </div>
                <label className="inline-flex items-center gap-2 text-sm text-text-muted min-h-8">
                  <input type="checkbox" className="w-4 h-4 accent-iph-burgundy" checked={includeSub} onChange={e => setIncludeSub(e.target.checked)} />
                  {t('عرض سجلات المجلدات الفرعية أيضا', 'Also show records in subfolders')}
                </label>
              </div>

              {/* Phones: one card per record */}
              <ul className="md:hidden divide-y divide-rule" aria-label={t('السجلات', 'Records')}>
                {records.length === 0 ? (
                  <li className="px-4 py-12 text-center text-text-muted">{t('لا توجد سجلات في هذا المجلد', 'No records in this folder')}</li>
                ) : records.map(r => (
                  <li key={r.id}>
                    <button
                      type="button"
                      onClick={() => setViewing(r)}
                      className="w-full text-start px-4 py-3.5 active:bg-iph-gold-cream transition-colors"
                      aria-label={t(`فتح السجل ${r.referenceNumber}`, `Open record ${r.referenceNumber}`)}
                    >
                      <span className="flex items-center gap-2.5">
                        <span className={stampClass(r.mailType)}>{MAIL_TYPE_LABEL[r.mailType]}</span>
                        <span className="font-semibold text-ink tabular-nums truncate" dir="auto">{r.confidential && <Lock className="inline w-3.5 h-3.5 text-rose-700 me-1 -mt-0.5" aria-label={t('سري', 'Confidential')} />}{r.referenceNumber}</span>
                        <span className="ms-auto text-xs text-text-muted tabular-nums whitespace-nowrap">{formatDate(r.letterDate)}</span>
                      </span>
                      <span className="block mt-2 text-[15px] text-text leading-snug line-clamp-2">{r.subject}</span>
                      <span className="flex items-center gap-x-3 gap-y-1 flex-wrap mt-1.5 text-xs text-text-muted">
                        {r.party && <span className="truncate max-w-full">{r.party}</span>}
                        <span className="inline-flex items-center gap-1 tabular-nums"><Paperclip className="w-3.5 h-3.5" aria-hidden="true" />{r.files.length}</span>
                        {includeSub && <span className="truncate">{r.folder.name}</span>}
                      </span>
                      {r.foundInFile && (
                        <span className="inline-flex items-center gap-1 mt-2 text-[11px] font-semibold text-seal-text bg-iph-gold-cream border border-rule rounded px-1.5">
                          <FileSearch className="w-3 h-3" aria-hidden="true" /> {t('وجدت الكلمة داخل الملف', 'Word found inside the file')}
                        </span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>

              <div className="hidden md:block overflow-x-auto">
                <table className="ledger min-w-[960px]">
                  <thead>
                    <tr>
                      <th className="!text-center">{t('م', 'No.')}</th>
                      <th>{t('نوع البريد', 'Mail type')}</th>
                      <th>{t('الرقم الإشاري', 'Reference no.')}</th>
                      <th>{t('الجهة', 'Party')}</th>
                      <th>{t('الموضوع', 'Subject')}</th>
                      <th>{t('تاريخ الرسالة', 'Letter date')}</th>
                      <th>{t('اسم الملف', 'File name')}</th>
                      <th>{t('الملفات', 'Files')}</th>
                      {includeSub && <th>{t('المجلد', 'Folder')}</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {records.length === 0 ? (
                      <tr><td colSpan={9} className="!py-14 text-center text-text-muted">{t('لا توجد سجلات في هذا المجلد', 'No records in this folder')}</td></tr>
                    ) : records.map((r, i) => (
                      <tr
                        key={r.id}
                        className="cursor-pointer"
                        tabIndex={0}
                        onClick={() => setViewing(r)}
                        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setViewing(r); } }}
                        aria-label={t(`فتح السجل ${r.referenceNumber}`, `Open record ${r.referenceNumber}`)}
                      >
                        <td className="row-no">{(page - 1) * PAGE_SIZE + i + 1}</td>
                        <td><span className={stampClass(r.mailType)}>{MAIL_TYPE_LABEL[r.mailType]}</span></td>
                        <td className="font-semibold text-ink tabular-nums whitespace-nowrap" dir="auto">{r.confidential && <Lock className="inline w-3.5 h-3.5 text-rose-700 me-1 -mt-0.5" aria-label={t('سري', 'Confidential')} />}{r.referenceNumber}</td>
                        <td>{r.party}</td>
                        <td className="max-w-xs">
                          <span className="line-clamp-2">{r.subject}</span>
                          {r.foundInFile && (
                            <span className="inline-flex items-center gap-1 mt-1 text-[11px] font-semibold text-seal-text bg-iph-gold-cream border border-rule rounded px-1.5">
                              <FileSearch className="w-3 h-3" aria-hidden="true" /> {t('وجدت الكلمة داخل الملف', 'Word found inside the file')}
                            </span>
                          )}
                        </td>
                        <td className="whitespace-nowrap tabular-nums text-text-muted">{formatDate(r.letterDate)}</td>
                        <td className="max-w-[14rem]"><span className="block truncate" dir="auto" title={r.fileName}>{r.fileName}</span></td>
                        <td className="text-text-muted"><span className="inline-flex items-center gap-1 tabular-nums"><Paperclip className="w-3.5 h-3.5" aria-hidden="true" />{r.files.length}</span></td>
                        {includeSub && <td className="text-xs text-text-muted">{r.folder.name}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 border-t border-rule bg-paper/60 text-sm text-text-muted">
                  <span className="tabular-nums">{t(`${total} سجل`, `${total} records`)}</span>
                  {pages > 1 && (
                    <div className="flex items-center gap-2">
                      <button className={secondaryBtn} disabled={page <= 1} onClick={() => setPage(page - 1)}>{t('السابق', 'Previous')}</button>
                      <span className="tabular-nums">{page} / {pages}</span>
                      <button className={secondaryBtn} disabled={page >= pages} onClick={() => setPage(page + 1)}>{t('التالي', 'Next')}</button>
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

      {exportOpen && selected && (
        <ExportDialog folder={selected} initial={{ ...filters, includeSub }} onClose={() => setExportOpen(false)} />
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
    axios.get(`${API}/users`, auth()).then(r => setUsers(r.data)).catch(async err => setError(await errorText(err, t('تعذر تحميل المستخدمين', 'Could not load the users'))));
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const res = await axios.post(`${API}/folders`, { name, ownerId: Number(ownerId) }, auth());
      onCreated(res.data.id);
    } catch (err) {
      setError(await errorText(err, t('تعذر إنشاء المجلد', 'Could not create the folder')));
    }
  };

  return (
    <Modal title={t('مجلد رئيسي جديد', 'New main folder')} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className={labelClass} htmlFor="rname">{t('اسم المجلد', 'Folder name')}</label>
          <input id="rname" className={inputClass} required value={name} onChange={e => setName(e.target.value)} placeholder={t('مثال: مكتب رئيس مجلس الإدارة', "e.g. Chairman's Office")} />
        </div>
        <div>
          <label className={labelClass} htmlFor="rowner">{t('مالك المجلد', 'Folder owner')}</label>
          <select id="rowner" className={inputClass} required value={ownerId} onChange={e => setOwnerId(e.target.value)}>
            <option value="" disabled>{t('اختر المالك...', 'Choose the owner...')}</option>
            {users.filter(u => u.isActive).map(u => <option key={u.id} value={u.id}>{u.name || u.email} ({u.email})</option>)}
          </select>
          <p className="text-xs text-text-muted mt-1.5">{t('المالك يدير هذا المجلد: ينشئ المجلدات الفرعية والمستخدمين ويمنح الصلاحيات.', 'The owner manages this folder: creates subfolders and users, and gives permissions.')}</p>
        </div>
        {error && <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-sm">{error}</div>}
        <div className="flex gap-3 max-sm:[&>button]:flex-1">
          <button type="submit" className={primaryBtn}>{t('إنشاء', 'Create')}</button>
          <button type="button" className={secondaryBtn} onClick={onClose}>{t('إلغاء', 'Cancel')}</button>
        </div>
      </form>
    </Modal>
  );
};

export default ArchivePage;
