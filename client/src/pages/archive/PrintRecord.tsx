import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { MAIL_TYPE_LABEL, formatDate, formatDateTime, formatSize, personName, type ArchiveRecord } from './archiveApi';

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
    const t = setTimeout(() => window.print(), 150);
    return () => { clearTimeout(t); window.removeEventListener('afterprint', after); };
  }, [onDone]);

  const me = JSON.parse(localStorage.getItem('user') || '{}');

  return createPortal(
    <div className="print-sheet" dir="rtl">
      <header className="print-head">
        <img src="/logo.png" alt="IPH" className="print-logo" />
        <div className="print-title">
          <div className="print-kicker">السجل الرسمي</div>
          <h1>أرشيف البريد</h1>
          <div className="print-sub">نموذج أرشفة بريد</div>
        </div>
        <div className="print-type">
          <span className={`print-box ${record.mailType === 'INCOMING' ? 'on' : ''}`}>وارد</span>
          <span className={`print-box ${record.mailType === 'OUTGOING' ? 'on' : ''}`}>صادر</span>
        </div>
      </header>

      <div className="print-meta">
        <span>المجلد: <b>{record.folder.name}</b></span>
        <span>التاريخ: <b>{formatDate(record.createdAt)}</b></span>
      </div>

      <section className="print-grid">
        <Row label="نوع البريد" value={MAIL_TYPE_LABEL[record.mailType]} />
        <Row label="تاريخ الرسالة" value={formatDate(record.letterDate)} />
        <Row label="الجهة" value={record.party} />
        <Row label="الرقم الإشاري" value={record.referenceNumber} />
        <Row label="الموضوع" value={record.subject} wide />
        <Row label="اسم المستلم" value={record.recipientName} />
        <Row label="الوثيقة" value={record.documentInfo} />
        <Row label="اسم الملف" value={record.fileName} wide />
        <Row label="ملاحظات" value={record.notes} wide />
      </section>

      <section className="print-files">
        <div className="print-label">الملفات المرفقة ({record.files.length})</div>
        <ol>
          {record.files.map(f => (
            <li key={f.id}><span dir="auto">{f.originalName}</span> <small>({formatSize(f.size)})</small></li>
          ))}
        </ol>
      </section>

      <section className="print-sign">
        <div><div className="print-label">أرشفه</div><div className="print-line">{personName(record.createdBy)}</div></div>
        <div><div className="print-label">التوقيع</div><div className="print-line" /></div>
        <div><div className="print-label">الختم</div><div className="print-line" /></div>
      </section>

      <footer className="print-foot">
        <span>طبع بواسطة: {me?.name || me?.email || '—'}</span>
        <span>تاريخ الطباعة: {formatDateTime(new Date().toISOString())}</span>
        <span>رقم السجل: {record.id}</span>
      </footer>
    </div>,
    document.body,
  );
};

export default PrintRecord;
