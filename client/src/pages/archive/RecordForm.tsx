import { useRef, useState } from 'react';
import axios from 'axios';
import { Paperclip, Save, X } from 'lucide-react';
import Modal from './Modal';
import DateInput from './DateInput';
import { useFileDrop } from './useFileDrop';
import {
  API, auth, ACCEPT_FILES, errorText, formatDate, formatSize, inputClass, labelClass, primaryBtn, secondaryBtn,
  type ArchiveRecord, type Folder,
} from './archiveApi';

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
    if (!form.mailType) return setError('اختر نوع البريد: وارد أو صادر');
    if (!form.letterDate) return setError('اكتب تاريخ الرسالة بالشكل يوم/شهر/سنة');
    if (!isEdit && files.length === 0) return setError('أرفق ملفا واحدا على الأقل');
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
      setError(await errorText(err, 'تعذر حفظ السجل'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={isEdit ? 'تعديل سجل' : 'سجل جديد'} onClose={onClose} wide>
      <form onSubmit={submit} className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 bg-iph-gold-cream border border-iph-gold-light/60 rounded-lg px-4 py-2.5 text-sm">
          <span>المجلد: <b className="text-ink font-serif">{folder.name}</b></span>
          <span>التاريخ: <b>{isEdit ? formatDate(record!.createdAt) : formatDate(today())}</b></span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4">
          {/* Right column (as on paper) */}
          <div className="space-y-4">
            <div>
              <span className={labelClass}>نوع البريد *</span>
              <div className="grid grid-cols-2 gap-2">
                {(['INCOMING', 'OUTGOING'] as const).map(t => (
                  <button
                    type="button"
                    key={t}
                    onClick={() => setForm({ ...form, mailType: t })}
                    className={`py-2.5 rounded-lg border text-sm font-bold transition-colors ${
                      form.mailType === t ? 'bg-iph-burgundy text-white border-iph-burgundy' : 'bg-sheet text-text-muted border-rule-strong hover:border-seal hover:bg-iph-gold-cream'
                    }`}
                  >
                    {t === 'INCOMING' ? 'وارد' : 'صادر'}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className={labelClass} htmlFor="party">الجهة *</label>
              <input id="party" className={inputClass} required value={form.party} onChange={set('party')} />
            </div>
            <div>
              <label className={labelClass} htmlFor="ref">الرقم الإشاري *</label>
              <input id="ref" className={inputClass} required value={form.referenceNumber} onChange={set('referenceNumber')} dir="auto" />
            </div>
            <div>
              <label className={labelClass} htmlFor="subject">الموضوع *</label>
              <textarea id="subject" className={`${inputClass} min-h-24`} required value={form.subject} onChange={set('subject')} />
            </div>
            <div>
              <label className={labelClass} htmlFor="notes">ملاحظات</label>
              <textarea id="notes" className={`${inputClass} min-h-20`} value={form.notes} onChange={set('notes')} />
            </div>
          </div>

          {/* Left column */}
          <div className="space-y-4">
            <div>
              <label className={labelClass} htmlFor="letterDate">تاريخ الرسالة *</label>
              <DateInput id="letterDate" required value={form.letterDate} onChange={v => setForm(f => ({ ...f, letterDate: v }))} />
            </div>
            <div>
              <label className={labelClass} htmlFor="recipient">اسم المستلم</label>
              <input id="recipient" className={inputClass} value={form.recipientName} onChange={set('recipientName')} />
            </div>
            <div>
              <label className={labelClass} htmlFor="doc">الوثيقة</label>
              <input id="doc" className={inputClass} value={form.documentInfo} onChange={set('documentInfo')} />
            </div>
            <div>
              <label className={labelClass} htmlFor="fileName">اسم الملف *</label>
              <input id="fileName" className={inputClass} required value={form.fileName} onChange={set('fileName')} />
            </div>

            {!isEdit && (
              <div {...dropProps} className={`rounded-xl transition-colors ${dragging ? 'ring-2 ring-seal bg-iph-gold-cream/60' : ''}`}>
                <span className={labelClass}>الملف (PDF، صور، Word، Excel) *</span>
                <input ref={fileInput} type="file" multiple accept={ACCEPT_FILES} className="hidden" onChange={e => addFiles(e.target.files)} />
                <button
                  type="button"
                  onClick={() => fileInput.current?.click()}
                  className="w-full flex items-center justify-center gap-2 min-h-12 bg-iph-gold-cream hover:bg-[#f3e7d3] text-ink font-semibold rounded-lg border-2 border-dashed border-seal transition-colors"
                >
                  <Paperclip className="w-4 h-4" aria-hidden="true" /> {dragging ? 'أفلت الملفات هنا' : 'إرفاق ملف أو اسحب الملفات إلى هنا'}
                </button>
                {files.length > 0 && (
                  <ul className="mt-2 space-y-1">
                    {files.map((f, i) => (
                      <li key={i} className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded px-3 py-1.5 text-sm">
                        <span className="truncate" dir="auto">{f.name}</span>
                        <span className="flex items-center gap-2 shrink-0">
                          <span className="text-xs text-slate-400">{formatSize(f.size)}</span>
                          <button type="button" onClick={() => setFiles(files.filter((_, j) => j !== i))} className="text-rose-500 hover:bg-rose-50 rounded-lg w-9 h-9 inline-flex items-center justify-center" aria-label="إزالة">
                            <X className="w-4 h-4" />
                          </button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="text-xs text-slate-400 mt-1">حتى 10 ملفات، 20 ميغابايت لكل ملف</p>
              </div>
            )}
            {isEdit && <p className="text-xs text-slate-500">لإضافة أو حذف الملفات افتح السجل.</p>}
          </div>
        </div>

        {error && <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-sm" role="alert">{error}</div>}

        <div className="flex justify-start gap-3 pt-2 border-t border-slate-100 max-sm:[&>button]:flex-1">
          <button type="submit" className={primaryBtn} disabled={saving}>
            <Save className="w-4 h-4" /> {saving ? 'جار الحفظ...' : 'حفظ'}
          </button>
          <button type="button" className={secondaryBtn} onClick={onClose}>إلغاء</button>
        </div>
      </form>
    </Modal>
  );
};

export default RecordForm;
