import { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { Download, Eye, FileText, Image as ImageIcon, Paperclip, Pencil, Printer, Trash2 } from 'lucide-react';
import Modal from './Modal';
import { useFileDrop } from './useFileDrop';
import PrintRecord from './PrintRecord';
import {
  API, auth, ACCEPT_FILES, MAIL_TYPE_LABEL, downloadFile, errorText, fetchFileUrl, formatDate, formatDateTime, formatSize,
  isImage, isPdf, personName, dangerBtn, secondaryBtn, primaryBtn,
  type ArchiveFileInfo, type ArchiveRecord, stampClass } from './archiveApi';
import { t } from '../../i18n';

type Props = {
  record: ArchiveRecord;
  onClose: () => void;
  onEdit: () => void;
  onChanged: (record: ArchiveRecord | null) => void; // null = deleted
};

const Field = ({ label, value }: { label: string; value: React.ReactNode }) => (
  <div>
    <dt className="text-xs font-semibold text-slate-500 mb-0.5">{label}</dt>
    <dd className="text-sm text-slate-800 whitespace-pre-wrap" dir="auto">{value || '—'}</dd>
  </div>
);

const RecordView = ({ record, onClose, onEdit, onChanged }: Props) => {
  const [preview, setPreview] = useState<{ file: ArchiveFileInfo; url: string } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const p = record.perms;

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);

  const openPreview = async (file: ArchiveFileInfo) => {
    setError('');
    try {
      setPreview({ file, url: await fetchFileUrl(file.id) });
    } catch (err) {
      setError(await errorText(err, t('تعذر فتح الملف', 'Could not open the file')));
    }
  };

  const download = async (file: ArchiveFileInfo) => {
    setError('');
    try { await downloadFile(file); } catch (err) { setError(await errorText(err, t('تعذر تنزيل الملف', 'Could not download the file'))); }
  };

  const uploadMore = async (list: FileList | null) => {
    if (busy) return;
    if (!list || list.length === 0) return;
    setBusy(true); setError('');
    try {
      const data = new FormData();
      Array.from(list).forEach(f => data.append('files', f));
      const res = await axios.post(`${API}/records/${record.id}/files`, data, auth());
      onChanged({ ...res.data, perms: record.perms });
    } catch (err) {
      setError(await errorText(err, t('تعذر رفع الملفات', 'Could not upload the files')));
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  const { dragging, dropProps } = useFileDrop(uploadMore, record.perms.edit);
  const [printing, setPrinting] = useState(false);
  const stopPrinting = useCallback(() => setPrinting(false), []);

  const removeFile = async (file: ArchiveFileInfo) => {
    if (!window.confirm(t(`حذف الملف "${file.originalName}"؟`, `Delete the file "${file.originalName}"?`))) return;
    setError('');
    try {
      await axios.delete(`${API}/files/${file.id}`, auth());
      if (preview?.file.id === file.id) setPreview(null);
      onChanged({ ...record, files: record.files.filter(f => f.id !== file.id) });
    } catch (err) {
      setError(await errorText(err, t('تعذر حذف الملف', 'Could not delete the file')));
    }
  };

  const removeRecord = async () => {
    if (!window.confirm(t(`حذف السجل "${record.referenceNumber}"؟ سيبقى محفوظا في سجل العمليات.`, `Delete the record "${record.referenceNumber}"? It will stay in the activity log.`))) return;
    setError('');
    try {
      await axios.delete(`${API}/records/${record.id}`, auth());
      onChanged(null);
    } catch (err) {
      setError(await errorText(err, t('تعذر حذف السجل', 'Could not delete the record')));
    }
  };

  return (
    <Modal title={`${record.referenceNumber} — ${record.fileName}`} onClose={onClose} wide>
      {printing && <PrintRecord record={record} onDone={stopPrinting} />}
      <div className="space-y-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className={stampClass(record.mailType)}>
            {MAIL_TYPE_LABEL[record.mailType]}
          </span>
          <span className="text-xs text-slate-500">{t('المجلد:', 'Folder:')} {record.folder.name}</span>
          <div className="flex-1" />
          <div className="w-full sm:w-auto grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
            <button className={`${secondaryBtn} col-span-2`} onClick={() => setPrinting(true)}><Printer className="w-4 h-4" aria-hidden="true" /> {t('طباعة النموذج', 'Print form')}</button>
            {p.edit && <button className={`${secondaryBtn} ${p.delete ? '' : 'col-span-2'}`} onClick={onEdit}><Pencil className="w-4 h-4" /> {t('تعديل', 'Edit')}</button>}
            {p.delete && <button className={`${dangerBtn} ${p.edit ? '' : 'col-span-2'}`} onClick={removeRecord}><Trash2 className="w-4 h-4" /> {t('حذف', 'Delete')}</button>}
          </div>
        </div>

        <dl className="grid grid-cols-2 md:grid-cols-3 gap-x-4 gap-y-3 sm:gap-4 bg-slate-50 border border-slate-200 rounded-xl p-3.5 sm:p-4">
          <Field label={t('الجهة', 'Party')} value={record.party} />
          <Field label={t('الرقم الإشاري', 'Reference no.')} value={record.referenceNumber} />
          <Field label={t('تاريخ الرسالة', 'Letter date')} value={formatDate(record.letterDate)} />
          <div className="col-span-2 md:col-span-3"><Field label={t('الموضوع', 'Subject')} value={record.subject} /></div>
          <Field label={t('اسم المستلم', 'Recipient')} value={record.recipientName} />
          <Field label={t('الوثيقة', 'Document')} value={record.documentInfo} />
          <Field label={t('اسم الملف', 'File name')} value={record.fileName} />
          <div className="col-span-2 md:col-span-3"><Field label={t('ملاحظات', 'Notes')} value={record.notes} /></div>
          <Field label={t('التاريخ (تاريخ الأرشفة)', 'Date archived')} value={formatDateTime(record.createdAt)} />
          <Field label={t('أضافه', 'Added by')} value={personName(record.createdBy)} />
          <div className="col-span-2 md:col-span-1"><Field label={t('آخر تعديل', 'Last edited')} value={record.updatedBy ? `${personName(record.updatedBy)} — ${formatDateTime(record.updatedAt)}` : '—'} /></div>
        </dl>

        <div {...dropProps} className={`rounded-xl transition-colors ${dragging ? 'ring-2 ring-seal bg-iph-gold-cream/60 p-2' : ''}`}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <h4 className="font-serif font-bold text-ink">{t(`الملفات (${record.files.length})`, `Files (${record.files.length})`)}</h4>
            {p.edit && (
              <>
                <input ref={fileInput} type="file" multiple accept={ACCEPT_FILES} className="hidden" onChange={e => uploadMore(e.target.files)} />
                <button className={primaryBtn} disabled={busy} onClick={() => fileInput.current?.click()}>
                  <Paperclip className="w-4 h-4" /> {busy ? t('جار الرفع...', 'Uploading...') : t('إضافة ملفات', 'Add files')}
                </button>
              </>
            )}
          </div>
          <ul className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
            {record.files.map(f => (
              <li key={f.id} className={`flex items-center gap-2 sm:gap-3 px-3 sm:px-4 py-2 ${preview?.file.id === f.id ? 'bg-iph-gold-cream' : ''}`}>
                {isImage(f.mimeType) ? <ImageIcon className="w-5 h-5 shrink-0 text-emerald-600" /> : <FileText className="w-5 h-5 shrink-0 text-rose-600" />}
                <span className="flex-1 truncate text-sm font-medium" dir="auto">{f.originalName}</span>
                <span className="text-xs text-slate-400 tabular-nums whitespace-nowrap max-sm:hidden">{formatSize(f.size)}</span>
                {(isImage(f.mimeType) || isPdf(f.mimeType)) && (
                  <button onClick={() => openPreview(f)} className="w-10 h-10 shrink-0 inline-flex items-center justify-center rounded-lg hover:bg-slate-100 text-slate-600" title={t('عرض', 'View')} aria-label={t('عرض', 'View')}><Eye className="w-4 h-4" /></button>
                )}
                <button onClick={() => download(f)} className="w-10 h-10 shrink-0 inline-flex items-center justify-center rounded-lg hover:bg-slate-100 text-slate-600" title={t('تنزيل', 'Download')} aria-label={t('تنزيل', 'Download')}><Download className="w-4 h-4" /></button>
                {p.edit && record.files.length > 1 && (
                  <button onClick={() => removeFile(f)} className="w-10 h-10 shrink-0 inline-flex items-center justify-center rounded-lg hover:bg-rose-50 text-rose-600" title={t('حذف الملف', 'Delete file')} aria-label={t('حذف الملف', 'Delete file')}><Trash2 className="w-4 h-4" /></button>
                )}
              </li>
            ))}
          </ul>
        </div>

        {error && <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-sm" role="alert">{error}</div>}

        {preview && (
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="bg-slate-100 px-4 py-1 text-sm font-semibold flex items-center justify-between gap-3">
              <span dir="auto" className="truncate min-w-0">{preview.file.originalName}</span>
              <button className="shrink-0 min-h-10 text-slate-500 hover:text-slate-800" onClick={() => setPreview(null)}>{t('إغلاق العرض', 'Close preview')}</button>
            </div>
            {isImage(preview.file.mimeType) ? (
              <img src={preview.url} alt={preview.file.originalName} className="max-h-[70vh] mx-auto object-contain bg-white" />
            ) : (
              <iframe src={preview.url} title={preview.file.originalName} className="w-full h-[70vh] bg-white" />
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};

export default RecordView;
