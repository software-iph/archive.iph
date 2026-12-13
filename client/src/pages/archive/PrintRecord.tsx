import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { MAIL_TYPE_LABEL, formatDate, formatDateTime, formatSize, personName, type ArchiveRecord } from './archiveApi';
import { t, dir } from '../../i18n';

// The record printed as the archive paper form (A4). Rendered outside the app,
// shown only when printing (see .print-sheet in index.css).
const Row = ({ label, value, wide }: { label: string; value?: string | null; wide?: boolean }) => (
  <div className={`print-field ${wide ? 'print-field-wide' : ''}`}>
    <div className="print-label">{label}</div>
    <div className="print-value" dir="auto">{value || '—'}</div>
  </div>
);

const PrintRecord = ({ record, onDone }: { record: ArchiveRecord; onDone: () => void }) => {
  useEffect(() => {
    const after = () => onDone();
    window.addEventListener('afterprint', after);
    // Let the sheet render (and the logo load) before opening the print dialog.
    const timer = setTimeout(() => window.print(), 150);
    return () => { clearTimeout(timer); window.removeEventListener('afterprint', after); };
  }, [onDone]);

  const me = JSON.parse(localStorage.getItem('user') || '{}');

  return createPortal(
    <div className="print-sheet" dir={dir}>
      <header className="print-head">
        <img src="/logo.png" alt="IPH" className="print-logo" />
        <div className="print-title">
          <div className="print-kicker">{t('السجل الرسمي', 'Official register')}</div>
          <h1>{t('أرشيف البريد', 'Mail archive')}</h1>
          <div className="print-sub">{t('نموذج أرشفة بريد', 'Mail archiving form')}</div>
        </div>
        <div className="print-type">
          <span className={`print-box ${record.mailType === 'INCOMING' ? 'on' : ''}`}>{t('وارد', 'Incoming')}</span>
          <span className={`print-box ${record.mailType === 'OUTGOING' ? 'on' : ''}`}>{t('صادر', 'Outgoing')}</span>
        </div>
      </header>

      <div className="print-meta">
        <span>{t('المجلد:', 'Folder:')} <b>{record.folder.name}</b></span>
        <span>{t('التاريخ:', 'Date:')} <b>{formatDate(record.createdAt)}</b></span>
      </div>

      <section className="print-grid">
        <Row label={t('نوع البريد', 'Mail type')} value={MAIL_TYPE_LABEL[record.mailType]} />
        <Row label={t('تاريخ الرسالة', 'Letter date')} value={formatDate(record.letterDate)} />
        <Row label={t('الجهة', 'Party')} value={record.party} />
        <Row label={t('الرقم الإشاري', 'Reference no.')} value={record.referenceNumber} />
        <Row label={t('الموضوع', 'Subject')} value={record.subject} wide />
        <Row label={t('اسم المستلم', 'Recipient')} value={record.recipientName} />
        <Row label={t('الوثيقة', 'Document')} value={record.documentInfo} />
        <Row label={t('اسم الملف', 'File name')} value={record.fileName} wide />
        <Row label={t('ملاحظات', 'Notes')} value={record.notes} wide />
      </section>

      <section className="print-files">
        <div className="print-label">{t(`الملفات المرفقة (${record.files.length})`, `Attached files (${record.files.length})`)}</div>
        <ol>
          {record.files.map(f => (
            <li key={f.id}><span dir="auto">{f.originalName}</span> <small>({formatSize(f.size)})</small></li>
          ))}
        </ol>
      </section>

      <section className="print-sign">
        <div><div className="print-label">{t('أرشفه', 'Archived by')}</div><div className="print-line">{personName(record.createdBy)}</div></div>
        <div><div className="print-label">{t('التوقيع', 'Signature')}</div><div className="print-line" /></div>
        <div><div className="print-label">{t('الختم', 'Stamp')}</div><div className="print-line" /></div>
      </section>

      <footer className="print-foot">
        <span>{t('طبع بواسطة:', 'Printed by:')} {me?.name || me?.email || '—'}</span>
        <span>{t('تاريخ الطباعة:', 'Printed on:')} {formatDateTime(new Date().toISOString())}</span>
        <span>{t('رقم السجل:', 'Record no.:')} {record.id}</span>
      </footer>
    </div>,
    document.body,
  );
};

export default PrintRecord;
