import { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { Archive, CheckCircle2, Download, FileText, Paperclip } from 'lucide-react';
import Modal from '../archive/Modal';
import DateInput from '../archive/DateInput';
import { API, auth, errorText, type Folder } from '../archive/archiveApi';
import { t } from '../../i18n';

export type CodeDoc = { id: number; code: string; title: string; documentType?: { name: string } | null };

const hasArabic = (s: string) => /[؀-ۿ]/.test(s);
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// Folders the person can add records to, in tree order with their depth.
export const useArchiveFolders = () => {
  const [folders, setFolders] = useState<Folder[] | null>(null);
  useEffect(() => {
    axios.get(`${API}/folders`, auth()).then(r => setFolders(r.data)).catch(() => setFolders([]));
  }, []);
  const writable = useMemo(() => {
    if (!folders) return [];
    const out: { f: Folder; depth: number }[] = [];
    const walk = (parentId: number | null, depth: number) =>
      folders.filter(f => f.parentId === parentId).forEach(f => { if (f.perms.add) out.push({ f, depth }); walk(f.id, depth + 1); });
    walk(null, 0);
    return out;
  }, [folders]);
  return { loaded: folders !== null, writable };
};

type Fields = {
  to_en: string; to_ar: string; subject_en: string; subject_ar: string; cc_en: string; cc_ar: string;
  body_en: string; body_ar: string; name_en: string; name_ar: string; title_en: string; title_ar: string;
};

// The form that opens when a generated code is archived: date and code are filled in,
// the person writes the letter (English, Arabic or both) and it is saved as a Word file in their folder.
// With flowRequestId (a code in its workflow) the filled Word file is attached to that request instead.
const ArchiveLetter = ({ doc, onClose, onArchived, flowRequestId, onAttached }: {
  doc: CodeDoc; onClose: () => void; onArchived?: (recordId: number) => void;
  flowRequestId?: number; onAttached?: (request: any) => void;
}) => {
  const inFlow = flowRequestId !== undefined;
  const folders = useArchiveFolders();
  const loaded = inFlow || folders.loaded;
  const writable = inFlow ? [] : folders.writable;
  const me = JSON.parse(localStorage.getItem('user') || '{}');
  const myName: string = me?.name || '';
  const [folderId, setFolderId] = useState('');
  const [date, setDate] = useState(today());
  const [f, setF] = useState<Fields>({
    to_en: '', to_ar: '', cc_en: '', cc_ar: '', body_en: '', body_ar: '', title_en: '', title_ar: '',
    subject_en: hasArabic(doc.title) ? '' : doc.title,
    subject_ar: hasArabic(doc.title) ? doc.title : '',
    name_en: hasArabic(myName) ? '' : myName,
    name_ar: hasArabic(myName) ? myName : '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'' | 'word' | 'archive'>('');
  const [done, setDone] = useState<{ id: number; folder: string } | null>(null);

  useEffect(() => { if (writable.length === 1) setFolderId(String(writable[0].f.id)); }, [writable]);
  const set = (k: keyof Fields) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  const payload = () => ({ ...f, date, folderId: Number(folderId) });

  const downloadWord = async () => {
    setError('');
    setBusy('word');
    try {
      const url0 = inFlow ? `/api/code-requests/${flowRequestId}/letter?preview=1` : `${API}/documents/${doc.id}/letter`;
      const res = await axios.post(url0, payload(), { ...auth(), responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${doc.code}.docx`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError(await errorText(err, t('تعذر إنشاء ملف Word', 'Could not create the Word file')));
    } finally {
      setBusy('');
    }
  };

  const archive = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy('archive');
    try {
      if (inFlow) {
        const res = await axios.post(`/api/code-requests/${flowRequestId}/letter`, payload(), auth());
        onAttached?.(res.data);
        onClose();
        return;
      }
      const res = await axios.post(`${API}/documents/${doc.id}/archive`, payload(), auth());
      setDone({ id: res.data.id, folder: res.data.folder?.name || '' });
      onArchived?.(res.data.id);
    } catch (err) {
      setError(await errorText(err, t('تعذرت الأرشفة', 'Could not archive')));
    } finally {
      setBusy('');
    }
  };

  // One row of the bilingual letter: English on the left, Arabic on the right, like the printed form.
  const pair = (label: [string, string], en: keyof Fields, ar: keyof Fields, opts: { area?: boolean; required?: boolean } = {}) => {
    const Field = opts.area ? 'textarea' : 'input';
    const common = 'field' + (opts.area ? ' !min-h-44 leading-relaxed' : '');
    return (
      <div>
        <span className="label">{t(label[0], label[1])}{opts.required && <span className="text-rose-600"> *</span>}</span>
        <div dir="ltr" className="grid sm:grid-cols-2 gap-2">
          <Field dir="ltr" lang="en" className={common} placeholder="English" aria-label={`${label[1]} (English)`}
            value={f[en]} onChange={set(en)} {...(opts.area ? { rows: 7 } : {})} />
          <Field dir="rtl" lang="ar" className={common} placeholder="العربية" aria-label={`${label[0]} (العربية)`}
            value={f[ar]} onChange={set(ar)} {...(opts.area ? { rows: 7 } : {})} />
        </div>
      </div>
    );
  };

  if (done) {
    return (
      <Modal title={t('تمت الأرشفة', 'Archived')} onClose={onClose}>
        <div className="text-center py-4 space-y-4">
          <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" aria-hidden="true" />
          <div>
            <p className="font-semibold text-ink">{t('حُفظت الرسالة في الأرشيف كبريد صادر', 'The letter was saved in the archive as outgoing mail')}</p>
            <p className="code-mono text-sm text-text-muted mt-1">{doc.code}</p>
            {done.folder && <p className="text-sm text-text-muted mt-1">{t(`في المجلد: ${done.folder}`, `In the folder: ${done.folder}`)}</p>}
          </div>
          <div className="flex flex-col sm:flex-row gap-2 justify-center">
            <Link to="/archive" className="btn btn-primary"><Archive className="w-4 h-4" aria-hidden="true" />{t('فتح الأرشيف', 'Open the archive')}</Link>
            <button type="button" className="btn btn-quiet" onClick={onClose}>{t('إغلاق', 'Close')}</button>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title={inFlow ? t('تعبئة نموذج الرسالة', 'Fill the letter form') : t('أرشفة الرمز كرسالة', 'Archive the code as a letter')} onClose={onClose} wide>
      {!loaded ? (
        <p className="text-center text-text-muted py-10">{t('جار التحميل...', 'Loading...')}</p>
      ) : !inFlow && writable.length === 0 ? (
        <div className="text-center py-8 space-y-2">
          <p className="font-semibold text-ink">{t('لا يوجد مجلد يمكنك الإضافة إليه', 'There is no folder you can add to')}</p>
          <p className="text-sm text-text-muted">{t('اطلب من مدير النظام أو مالك المجلد صلاحية «إضافة» على مجلد.', 'Ask the main admin or a folder owner for “Add” access to a folder.')}</p>
        </div>
      ) : (
        <form onSubmit={archive} className="space-y-5">
          {/* What is filled in automatically */}
          <div className="rounded-2xl ruled-ink text-white p-4 sm:p-5 grid sm:grid-cols-[1fr_auto] gap-3 items-center">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-iph-gold-base">{doc.documentType?.name || t('رسالة', 'Letter')}</p>
              <p className="code-mono text-lg sm:text-xl mt-1 break-all">{doc.code}</p>
              <p className="text-sm text-white/70 mt-0.5 truncate" dir="auto">{doc.title}</p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs text-iph-gold-light/90"><FileText className="w-4 h-4" aria-hidden="true" />{t('الرقم الإشاري والتاريخ يعبآن تلقائيا', 'Reference no. and date are filled in for you')}</span>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            {!inFlow && <div>
              <label className="label" htmlFor="al-folder">{t('حفظ في المجلد', 'Save in folder')}<span className="text-rose-600"> *</span></label>
              <select id="al-folder" className="field" required value={folderId} onChange={e => setFolderId(e.target.value)}>
                <option value="" disabled>{t('اختر المجلد...', 'Choose the folder...')}</option>
                {writable.map(({ f: folder, depth }) => (
                  <option key={folder.id} value={folder.id}>{'  '.repeat(depth)}{depth ? '└ ' : ''}{folder.name}</option>
                ))}
              </select>
            </div>}
            <div>
              <span className="label">{t('التاريخ', 'Date')}<span className="text-rose-600"> *</span></span>
              <DateInput value={date} onChange={setDate} required ariaLabel={t('التاريخ', 'Date')} />
            </div>
          </div>

          {pair(['إلى', 'To'], 'to_en', 'to_ar', { required: true })}
          {pair(['الموضوع', 'Subject'], 'subject_en', 'subject_ar')}
          {pair(['نسخة إلى', 'CC'], 'cc_en', 'cc_ar')}
          {pair(['نص الرسالة', 'Message'], 'body_en', 'body_ar', { area: true, required: true })}
          <p className="text-xs text-text-muted -mt-3">{t('اكتب بالإنجليزية أو العربية أو كليهما. كل سطر يصبح فقرة في الرسالة.', 'Write in English, Arabic or both. Each line becomes a paragraph in the letter.')}</p>
          <div className="grid sm:grid-cols-2 gap-4">
            {pair(['اسم الموقّع', 'Signed by'], 'name_en', 'name_ar')}
            {pair(['الصفة الوظيفية', 'Job title'], 'title_en', 'title_ar')}
          </div>

          {error && <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-sm" role="alert">{error}</div>}

          <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-2 pt-1">
            <button type="button" className="btn btn-quiet" onClick={onClose}>{t('إلغاء', 'Cancel')}</button>
            <span className="flex-1" />
            <button type="button" className="btn btn-quiet" onClick={downloadWord} disabled={!!busy}>
              <Download className="w-4 h-4" aria-hidden="true" />{busy === 'word' ? t('جار التجهيز...', 'Preparing...') : t('معاينة ملف Word', 'Preview the Word file')}
            </button>
            {inFlow ? (
              <button type="submit" className="btn btn-primary sm:min-w-40" disabled={!!busy}>
                <Paperclip className="w-4 h-4" aria-hidden="true" />{busy === 'archive' ? t('جار الإرفاق...', 'Attaching...') : t('إرفاق بالطلب', 'Attach to the request')}
              </button>
            ) : (
              <button type="submit" className="btn btn-primary sm:min-w-40" disabled={!!busy}>
                <Archive className="w-4 h-4" aria-hidden="true" />{busy === 'archive' ? t('جار الأرشفة...', 'Archiving...') : t('أرشفة', 'Archive')}
              </button>
            )}
          </div>
        </form>
      )}
    </Modal>
  );
};

export default ArchiveLetter;
