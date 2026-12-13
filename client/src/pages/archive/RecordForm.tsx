import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { AlertCircle, CheckCircle2, Paperclip, Save, X } from 'lucide-react';
import SearchableSelect from '../../components/SearchableSelect';
import Modal from './Modal';
import DateInput from './DateInput';
import { useFileDrop } from './useFileDrop';
import {
  API, auth, ACCEPT_FILES, errorText, formatDate, formatSize, inputClass, labelClass, primaryBtn, secondaryBtn,
  type ArchiveRecord, type Folder,
} from './archiveApi';
import { t } from '../../i18n';

type Props = {
  folder: Folder;
  record?: ArchiveRecord; // when set: edit mode
  onClose: () => void;
  onSaved: (record: ArchiveRecord) => void;
};

const today = () => new Date().toISOString().slice(0, 10);
// Local yyyy-mm-dd of a stored date (avoids moving a day across time zones).
const localIso = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// The form follows the layout of the paper archive form.
const RecordForm = ({ folder, record, onClose, onSaved }: Props) => {
  const isEdit = !!record;
  const [form, setForm] = useState({
    mailType: record?.mailType || '',
    party: record?.party || '',
    referenceNumber: record?.referenceNumber || '',
    subject: record?.subject || '',
    notes: record?.notes || '',
    letterDate: record ? localIso(record.letterDate) : '',
    recipientName: record?.recipientName || '',
    documentInfo: record?.documentInfo || '',
    fileName: record?.fileName || '',
  });
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  // Reference no.: type one, or tick the box to pick a generated code that no record uses yet.
  // A reference already on another record can't be used again.
  type UnusedCode = { id: number; code: string; title: string; documentType?: { name: string } | null };
  const [codes, setCodes] = useState<UnusedCode[]>([]);
  const [useCode, setUseCode] = useState(false);
  const [refUsed, setRefUsed] = useState<boolean | null>(null);
  useEffect(() => {
    axios.get(`${API}/unused-codes`, auth()).then(r => setCodes(r.data)).catch(() => setCodes([]));
  }, []);
  useEffect(() => {
    const ref = form.referenceNumber.trim();
    if (!ref || (isEdit && ref.toLowerCase() === record!.referenceNumber.toLowerCase())) { setRefUsed(null); return; }
    const timer = setTimeout(() => {
      axios.get(`${API}/reference-check`, { ...auth(), params: { ref, exceptId: record?.id } })
        .then(r => setRefUsed(r.data.used)).catch(() => setRefUsed(null));
    }, 350);
    return () => clearTimeout(timer);
  }, [form.referenceNumber]);
  const pickCode = (value: string | number) => {
    const c = codes.find(x => x.code === value);
    if (!c) return;
    setForm(prev => ({
      ...prev,
      referenceNumber: c.code,
      subject: prev.subject || c.title,
      documentInfo: prev.documentInfo || c.documentType?.name || '',
    }));
  };

  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    // Copy now: clearing the input below empties the live FileList.
    const picked = Array.from(list);
    setFiles(prev => [...prev, ...picked]);
    if (fileInput.current) fileInput.current.value = '';
  };

  const { dragging, dropProps } = useFileDrop(addFiles, !isEdit);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!form.mailType) return setError(t('اختر نوع البريد: وارد أو صادر', 'Choose the mail type: incoming or outgoing'));
    if (!form.letterDate) return setError(t('اكتب تاريخ الرسالة بالشكل يوم/شهر/سنة', 'Enter the letter date as dd/mm/yyyy'));
    if (refUsed) return setError(t('الرقم الإشاري مستخدم في سجل آخر، اختر رقما غيره', 'The reference no. is already used in another record; choose another one'));
    if (!isEdit && files.length === 0) return setError(t('أرفق ملفا واحدا على الأقل', 'Attach at least one file'));
    setSaving(true);
    try {
      let saved: ArchiveRecord;
      if (isEdit) {
        saved = (await axios.put(`${API}/records/${record!.id}`, form, auth())).data;
      } else {
        const data = new FormData();
        data.append('folderId', String(folder.id));
        Object.entries(form).forEach(([k, v]) => data.append(k, v));
        files.forEach(f => data.append('files', f));
        saved = (await axios.post(`${API}/records`, data, auth())).data;
      }
      onSaved(saved);
    } catch (err) {
      setError(await errorText(err, t('تعذر حفظ السجل', 'Could not save the record')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={isEdit ? t('تعديل سجل', 'Edit record') : t('سجل جديد', 'New record')} onClose={onClose} wide>
      <form onSubmit={submit} className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 bg-iph-gold-cream border border-iph-gold-light/60 rounded-lg px-4 py-2.5 text-sm">
          <span>{t('المجلد:', 'Folder:')} <b className="text-ink font-serif">{folder.name}</b></span>
          <span>{t('التاريخ:', 'Date:')} <b>{isEdit ? formatDate(record!.createdAt) : formatDate(today())}</b></span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4">
          {/* Start column (right on the Arabic paper form) */}
          <div className="space-y-4">
            <div>
              <span className={labelClass}>{t('نوع البريد *', 'Mail type *')}</span>
              <div className="grid grid-cols-2 gap-2">
                {(['INCOMING', 'OUTGOING'] as const).map(mt => (
                  <button
                    type="button"
                    key={mt}
                    onClick={() => setForm({ ...form, mailType: mt })}
                    className={`py-2.5 rounded-lg border text-sm font-bold transition-colors ${
                      form.mailType === mt ? 'bg-iph-burgundy text-white border-iph-burgundy' : 'bg-sheet text-text-muted border-rule-strong hover:border-seal hover:bg-iph-gold-cream'
                    }`}
                  >
                    {mt === 'INCOMING' ? t('وارد', 'Incoming') : t('صادر', 'Outgoing')}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className={labelClass} htmlFor="party">{t('الجهة *', 'Party *')}</label>
              <input id="party" className={inputClass} required value={form.party} onChange={set('party')} />
            </div>
            <div>
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <label className={labelClass} htmlFor="ref">{t('الرقم الإشاري *', 'Reference no. *')}</label>
                {codes.length > 0 && (
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-seal-text cursor-pointer select-none mb-1.5">
                    <input type="checkbox" className="w-4 h-4 accent-iph-burgundy" checked={useCode}
                      onChange={e => { setUseCode(e.target.checked); if (e.target.checked) setForm(prev => ({ ...prev, referenceNumber: '' })); }} />
                    {t(`استخدام رمز مُنشأ غير مستخدم (${codes.length})`, `Use a generated code not used yet (${codes.length})`)}
                  </label>
                )}
              </div>
              {useCode ? (
                <SearchableSelect
                  className="w-full"
                  placeholder={t('ابحث واختر الرمز...', 'Search and pick the code...')}
                  value={form.referenceNumber}
                  onChange={pickCode}
                  options={codes.map(c => ({ value: c.code, label: `${c.code} — ${c.title}`, group: c.documentType?.name }))}
                />
              ) : (
                <input id="ref" className={inputClass} required value={form.referenceNumber} onChange={set('referenceNumber')} dir="auto"
                  aria-invalid={refUsed === true} aria-describedby="ref-status" />
              )}
              <p id="ref-status" className="text-xs mt-1.5 min-h-4" aria-live="polite">
                {refUsed === true && (
                  <span className="inline-flex items-center gap-1 text-rose-700"><AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />{t('هذا الرقم مستخدم في سجل آخر ولا يمكن تكراره', 'This number is used in another record and cannot be repeated')}</span>
                )}
                {refUsed === false && (
                  <span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />{t('الرقم متاح', 'The number is available')}</span>
                )}
              </p>
            </div>
            <div>
              <label className={labelClass} htmlFor="subject">{t('الموضوع *', 'Subject *')}</label>
              <textarea id="subject" className={`${inputClass} min-h-24`} required value={form.subject} onChange={set('subject')} />
            </div>
            <div>
              <label className={labelClass} htmlFor="notes">{t('ملاحظات', 'Notes')}</label>
              <textarea id="notes" className={`${inputClass} min-h-20`} value={form.notes} onChange={set('notes')} />
            </div>
          </div>

          {/* End column */}
          <div className="space-y-4">
            <div>
              <label className={labelClass} htmlFor="letterDate">{t('تاريخ الرسالة *', 'Letter date *')}</label>
              <DateInput id="letterDate" required value={form.letterDate} onChange={v => setForm(f => ({ ...f, letterDate: v }))} />
            </div>
            <div>
              <label className={labelClass} htmlFor="recipient">{t('اسم المستلم', 'Recipient')}</label>
              <input id="recipient" className={inputClass} value={form.recipientName} onChange={set('recipientName')} />
            </div>
            <div>
              <label className={labelClass} htmlFor="doc">{t('الوثيقة', 'Document')}</label>
              <input id="doc" className={inputClass} value={form.documentInfo} onChange={set('documentInfo')} />
            </div>
            <div>
              <label className={labelClass} htmlFor="fileName">{t('اسم الملف *', 'File name *')}</label>
              <input id="fileName" className={inputClass} required value={form.fileName} onChange={set('fileName')} />
            </div>

            {!isEdit && (
              <div {...dropProps} className={`rounded-xl transition-colors ${dragging ? 'ring-2 ring-seal bg-iph-gold-cream/60' : ''}`}>
                <span className={labelClass}>{t('الملف (PDF، صور، Word، Excel) *', 'File (PDF, images, Word, Excel) *')}</span>
                <input ref={fileInput} type="file" multiple accept={ACCEPT_FILES} className="hidden" onChange={e => addFiles(e.target.files)} />
                <button
                  type="button"
                  onClick={() => fileInput.current?.click()}
                  className="w-full flex items-center justify-center gap-2 min-h-12 bg-iph-gold-cream hover:bg-[#f3e7d3] text-ink font-semibold rounded-lg border-2 border-dashed border-seal transition-colors"
                >
                  <Paperclip className="w-4 h-4" aria-hidden="true" /> {dragging ? t('أفلت الملفات هنا', 'Drop the files here') : t('إرفاق ملف أو اسحب الملفات إلى هنا', 'Attach a file or drag files here')}
                </button>
                {files.length > 0 && (
                  <ul className="mt-2 space-y-1">
                    {files.map((f, i) => (
                      <li key={i} className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded px-3 py-1.5 text-sm">
                        <span className="truncate" dir="auto">{f.name}</span>
                        <span className="flex items-center gap-2 shrink-0">
                          <span className="text-xs text-slate-400">{formatSize(f.size)}</span>
                          <button type="button" onClick={() => setFiles(files.filter((_, j) => j !== i))} className="text-rose-500 hover:bg-rose-50 rounded-lg w-9 h-9 inline-flex items-center justify-center" aria-label={t('إزالة', 'Remove')}>
                            <X className="w-4 h-4" />
                          </button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="text-xs text-slate-400 mt-1">{t('حتى 10 ملفات، 20 ميغابايت لكل ملف', 'Up to 10 files, 20 MB each')}</p>
              </div>
            )}
            {isEdit && <p className="text-xs text-slate-500">{t('لإضافة أو حذف الملفات افتح السجل.', 'To add or delete files, open the record.')}</p>}
          </div>
        </div>

        {error && <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-sm" role="alert">{error}</div>}

        <div className="flex justify-start gap-3 pt-2 border-t border-slate-100 max-sm:[&>button]:flex-1">
          <button type="submit" className={primaryBtn} disabled={saving}>
            <Save className="w-4 h-4" /> {saving ? t('جار الحفظ...', 'Saving...') : t('حفظ', 'Save')}
          </button>
          <button type="button" className={secondaryBtn} onClick={onClose}>{t('إلغاء', 'Cancel')}</button>
        </div>
      </form>
    </Modal>
  );
};

export default RecordForm;
