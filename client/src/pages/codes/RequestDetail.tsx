import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft, ArrowRight, Check, CheckCircle2, Download, Eye, FileText, Lock, Paperclip, Save, Send, Trash2, Undo2, Upload, X,
} from 'lucide-react';
import { apiError } from '../../api';
import { t, isAr } from '../../i18n';
import DateInput from '../archive/DateInput';
import { ACCEPT_FILES, errorText } from '../archive/archiveApi';
import ArchiveLetter, { useArchiveFolders } from './ArchiveLetter';
import { ACTION_TEXT, STAGE, Stepper, auth, flowChanged, kindText, sizeText, stageCls, stageLabel, when, who, type FlowRequest } from './flow';

type Details = { folderId: string; confidential: boolean; mailType: 'INCOMING' | 'OUTGOING'; party: string; subject: string; notes: string; letterDate: string };
type Action = 'submit' | 'forward' | 'approve' | 'finalize' | 'return' | 'reject' | 'cancel';

const isoDay = (iso?: string | null) => {
  const d = iso ? new Date(iso) : new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const detailsOf = (r: FlowRequest): Details => ({
  folderId: r.folderId ? String(r.folderId) : '',
  confidential: r.confidential,
  mailType: r.archiveData?.mailType || 'OUTGOING',
  party: r.archiveData?.party || '',
  subject: r.archiveData?.subject || r.title,
  notes: r.archiveData?.notes || '',
  letterDate: isoDay(r.archiveData?.letterDate),
});

// One code's workflow: the document, where it is kept, who has it now, and what was done so far.
const RequestDetail = () => {
  const { id } = useParams();
  const [r, setR] = useState<FlowRequest | null>(null);
  const [error, setError] = useState('');
  const [notFound, setNotFound] = useState(false);
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  const [confirming, setConfirming] = useState<Action | null>(null);
  const [details, setDetails] = useState<Details | null>(null);
  const [dirty, setDirty] = useState(false);
  const [letterOpen, setLetterOpen] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const { writable } = useArchiveFolders();
  const Back = isAr ? ArrowRight : ArrowLeft;

  const take = (data: FlowRequest) => { setR(data); setDetails(detailsOf(data)); setDirty(false); };
  useEffect(() => {
    axios.get(`/api/code-requests/${id}`, auth()).then(res => take(res.data)).catch(err => {
      if (err?.response?.status === 404) setNotFound(true);
      else setError(apiError(err, t('تعذر تحميل الطلب', 'Could not load the request')));
    });
  }, [id]);

  const run = async (label: string, fn: () => Promise<any>) => {
    setBusy(label);
    setError('');
    try {
      const res = await fn();
      if (res?.data?.id) take(res.data);
      flowChanged();
      return true;
    } catch (err) {
      setError(await errorText(err, t('تعذر تنفيذ العملية', 'Could not complete the action')));
      return false;
    } finally {
      setBusy('');
    }
  };

  const saveDetails = () => details && run('save', () => axios.put(`/api/code-requests/${id}`, {
    folderId: details.folderId ? Number(details.folderId) : null,
    confidential: details.confidential,
    archiveData: { mailType: details.mailType, party: details.party, subject: details.subject, notes: details.notes, letterDate: details.letterDate },
  }, auth()));

  const act = async (action: Action) => {
    if ((action === 'return' || action === 'reject') && !note.trim()) {
      setError(t('اكتب السبب في الملاحظة ليعرفه صاحب الطلب', 'Write the reason in the note so the requester knows'));
      return;
    }
    if (action === 'submit' && dirty && !(await saveDetails())) return;
    const ok = await run(action, () => axios.post(`/api/code-requests/${id}/${action}`, { note }, auth()));
    if (ok) { setNote(''); setConfirming(null); }
  };

  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    const form = new FormData();
    Array.from(files).forEach(f => form.append('files', f));
    await run('upload', () => axios.post(`/api/code-requests/${id}/files`, form, auth()));
    if (fileInput.current) fileInput.current.value = '';
  };

  const openFile = async (fileId: number, name: string, download: boolean) => {
    try {
      const res = await axios.get(`/api/code-requests/${id}/files/${fileId}`, { ...auth(), params: download ? { download: 1 } : {}, responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      if (download) {
        const a = document.createElement('a');
        a.href = url; a.download = name; a.click();
      } else window.open(url, '_blank', 'noopener');
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      setError(await errorText(err, t('تعذر فتح الملف', 'Could not open the file')));
    }
  };

  if (notFound) {
    return (
      <div className="page">
        <div className="sheet py-16 px-6 text-center">
          <p className="text-base font-semibold text-ink">{t('الطلب غير موجود أو ليس لديك صلاحية رؤيته', 'This request does not exist or you cannot see it')}</p>
          <Link to="/codes/requests" className="btn btn-quiet mt-4"><Back className="w-4 h-4" aria-hidden="true" />{t('مسار الاعتماد', 'Workflow')}</Link>
        </div>
      </div>
    );
  }
  if (!r || !details) return <div className="page"><p className="text-center text-text-muted py-16">{error || t('جار التحميل...', 'Loading...')}</p></div>;

  const set = <K extends keyof Details>(k: K, v: Details[K]) => { setDetails({ ...details, [k]: v }); setDirty(true); };
  const can = r.can;
  const anyAction = can.submit || can.forward || can.approve || can.finalize || can.return || can.reject || can.cancel;
  const tag = `T${r.tGroup.value}`;
  const dcStage = r.stage === 'DC_REVIEW' || r.stage === 'DC_FINAL';
  const folderName = r.folder?.name;

  const button = (action: Action, label: string, cls: string, Icon: typeof Check, confirm = false) => (
    <button type="button" className={`btn ${cls}`} disabled={!!busy}
      onClick={() => (confirm && confirming !== action ? setConfirming(action) : act(action))}>
      <Icon className="w-4 h-4" aria-hidden="true" />
      {busy === action ? t('جار التنفيذ...', 'Working...') : confirm && confirming === action ? t(`تأكيد: ${label}`, `Confirm: ${label}`) : label}
    </button>
  );

  return (
    <div className="page">
      <header className="page-head">
        <div className="min-w-0">
          <Link to="/codes/requests" className="inline-flex items-center gap-1.5 text-sm font-semibold text-seal-text hover:text-ink mb-2">
            <Back className="w-4 h-4" aria-hidden="true" />{t('مسار الاعتماد', 'Workflow')}
          </Link>
          <h1 className="page-title" dir="auto">{r.title}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
            {r.document && <span className="code-mono px-2.5 py-1 rounded-lg bg-sheet ring-1 ring-rule text-ink select-all" dir="ltr">{r.document.code}</span>}
            <span className="code-mono text-xs font-bold px-2 py-1 rounded-md bg-ink text-iph-gold-light">{tag}</span>
            {r.confidential && <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-rose-50 text-rose-800 ring-1 ring-inset ring-rose-200"><Lock className="w-3.5 h-3.5" aria-hidden="true" />{t('سري', 'Confidential')}</span>}
            <span className={`px-2.5 py-1 rounded-full text-xs font-bold ring-1 ring-inset ${stageCls(r)}`}>{stageLabel(r)}</span>
          </div>
        </div>
      </header>

      <Stepper r={r} />

      {r.stage === 'DRAFT' && r.reason && (
        <div className="mt-4 rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-900" role="status">
          <p className="font-semibold">{t('أُعيد إليك للتعديل', 'Returned to you for changes')}</p>
          <p className="mt-0.5" dir="auto">{r.reason}</p>
        </div>
      )}
      {r.stage === 'REJECTED' && r.reason && (
        <div className="mt-4 rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-900">
          <p className="font-semibold">{t('سبب الرفض', 'Reason for rejection')}</p>
          <p className="mt-0.5" dir="auto">{r.reason}</p>
          <p className="mt-1 text-xs text-rose-800/80">{t('أُلغي هذا الرمز ولن يُعطى لمستند آخر.', 'This code was cancelled and will not be given to another document.')}</p>
        </div>
      )}
      {r.stage === 'DONE' && (
        <div className="mt-4 rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm text-emerald-900 flex items-start gap-2">
          <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
          <p>{r.confidential
            ? t(`أُرشف في مجلد صاحب الطلب${folderName ? ` (${folderName})` : ''} كمستند سري يراه صاحب الطلب والمعتمِد فقط.`, `Archived in the requester's folder${folderName ? ` (${folderName})` : ''} as a confidential record seen only by the requester and the approver.`)
            : t(`أُرشف في ${folderName ? `مجلد صاحب الطلب (${folderName}) و` : ''}مجلد مراقبة الوثائق.`, `Archived in ${folderName ? `the requester's folder (${folderName}) and ` : ''}the Document Control folder.`)}
            {' '}<Link to="/archive" className="font-semibold underline">{t('فتح الأرشيف', 'Open the archive')}</Link></p>
        </div>
      )}

      {error && <div className="mt-4 p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-sm" role="alert">{error}</div>}

      <div className="mt-6 grid lg:grid-cols-[minmax(0,1fr)_340px] gap-6 items-start">
        <div className="space-y-6 min-w-0">
          {/* The document */}
          <section className="sheet p-5 sm:p-6" aria-labelledby="doc-h">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="doc-h" className="text-base font-bold text-ink">{t('المستند', 'The document')}</h2>
              {can.files && (
                <div className="flex flex-wrap gap-2">
                  {r.document && r.stage === 'DRAFT' && (
                    <button type="button" className="btn btn-quiet" onClick={() => setLetterOpen(true)} disabled={!!busy}>
                      <FileText className="w-4 h-4" aria-hidden="true" />{t('تعبئة نموذج الرسالة', 'Fill the letter form')}
                    </button>
                  )}
                  <button type="button" className="btn btn-quiet" onClick={() => fileInput.current?.click()} disabled={!!busy}>
                    <Upload className="w-4 h-4" aria-hidden="true" />{busy === 'upload' ? t('جار الرفع...', 'Uploading...') : dcStage ? t('رفع النسخة المعدّلة', 'Upload the revised version') : t('رفع ملف', 'Upload a file')}
                  </button>
                  <input ref={fileInput} type="file" multiple accept={ACCEPT_FILES} className="sr-only" tabIndex={-1} aria-hidden="true" onChange={e => upload(e.target.files)} />
                </div>
              )}
            </div>
            {can.files && dcStage && (
              <p className="mt-2 text-sm text-text-muted">{t('يمكنك إعادة كتابة المستند وتنظيمه ورفعه، أو إبقاؤه كما هو. يُؤرشف ما يبقى في القائمة.', 'You can rewrite and organise the document and upload it, or keep it as it is. What stays in this list is archived.')}</p>
            )}
            {r.files.length === 0 ? (
              <div className="mt-4 rounded-xl border-[1.5px] border-dashed border-rule-strong px-4 py-8 text-center">
                <Paperclip className="w-6 h-6 mx-auto text-text-muted" aria-hidden="true" />
                <p className="mt-2 text-sm font-semibold text-ink">{t('لم يُرفق المستند بعد', 'No document attached yet')}</p>
                {can.files && <p className="text-xs text-text-muted mt-1">{t('املأ نموذج الرسالة (يحمل الرمز والتاريخ تلقائيا) أو ارفع مستندك بالعربية أو الإنجليزية.', 'Fill the letter form (it carries the code and date for you) or upload your document in Arabic or English.')}</p>}
              </div>
            ) : (
              <ul className="mt-4 divide-y divide-rule rounded-xl border border-rule overflow-hidden">
                {r.files.map(f => (
                  <li key={f.id} className="flex items-center gap-3 px-3 sm:px-4 py-3 bg-sheet">
                    <FileText className="w-5 h-5 text-seal-text shrink-0" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <button type="button" className="block max-w-full truncate text-start font-semibold text-ink hover:underline" dir="auto"
                        onClick={() => openFile(f.id, f.originalName, false)} title={f.originalName}>{f.originalName}</button>
                      <p className="text-xs text-text-muted mt-0.5">
                        {sizeText(f.size)} · {who(f.uploadedBy)} · {STAGE[f.stage]?.label} · {when(f.createdAt)}
                      </p>
                    </div>
                    <button type="button" className="icon-btn !w-9 !h-9" onClick={() => openFile(f.id, f.originalName, false)} title={t('عرض', 'View')} aria-label={t('عرض', 'View')}><Eye className="w-4 h-4" /></button>
                    <button type="button" className="icon-btn !w-9 !h-9" onClick={() => openFile(f.id, f.originalName, true)} title={t('تنزيل', 'Download')} aria-label={t('تنزيل', 'Download')}><Download className="w-4 h-4" /></button>
                    {can.files && (
                      <button type="button" className="icon-btn !w-9 !h-9 hover:!text-rose-700" disabled={!!busy}
                        onClick={() => run('remove', () => axios.delete(`/api/code-requests/${id}/files/${f.id}`, auth()))}
                        title={t('إزالة', 'Remove')} aria-label={t('إزالة', 'Remove')}><Trash2 className="w-4 h-4" /></button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Where it is archived (the requester, while it is with them) */}
          {can.edit && (
            <section className="sheet p-5 sm:p-6 space-y-4" aria-labelledby="arc-h">
              <div>
                <h2 id="arc-h" className="text-base font-bold text-ink">{t('بيانات الأرشفة', 'Archive details')}</h2>
                <p className="text-sm text-text-muted mt-0.5">{t('تُستعمل عند أرشفة المستند في نهاية المسار.', 'Used when the document is archived at the end of the workflow.')}</p>
              </div>
              <label className="flex items-start gap-3 rounded-xl border border-rule bg-paper/60 px-4 py-3 cursor-pointer has-[:checked]:border-rose-300 has-[:checked]:bg-rose-50/60">
                <input type="checkbox" className="mt-1 h-4 w-4 accent-rose-700" checked={details.confidential} onChange={e => set('confidential', e.target.checked)} />
                <span>
                  <span className="flex items-center gap-1.5 font-semibold text-ink"><Lock className="w-4 h-4 text-rose-700" aria-hidden="true" />{t('مستند سري', 'Confidential document')}</span>
                  <span className="block text-xs text-text-muted mt-0.5">{t('لا يمر بمراقبة الوثائق، ويُحفظ في مجلدك فقط ويراه أنت ومعتمِد T.', 'Skips Document Control; kept only in your folder, seen by you and the T approver.')}</span>
                </span>
              </label>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="rd-folder" className="label">{t('مجلدك في الأرشيف', 'Your archive folder')}{details.confidential && <span className="text-rose-600"> *</span>}</label>
                  <select id="rd-folder" className="field" value={details.folderId} onChange={e => set('folderId', e.target.value)}>
                    <option value="">{details.confidential ? t('اختر المجلد...', 'Choose the folder...') : t('بدون — يُحفظ في مراقبة الوثائق فقط', 'None — kept in Document Control only')}</option>
                    {writable.map(({ f, depth }) => (
                      <option key={f.id} value={f.id}>{'  '.repeat(depth)}{depth ? '└ ' : ''}{f.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="rd-type" className="label">{t('نوع البريد', 'Mail type')}</label>
                  <select id="rd-type" className="field" value={details.mailType} onChange={e => set('mailType', e.target.value as Details['mailType'])}>
                    <option value="OUTGOING">{t('صادر', 'Outgoing')}</option>
                    <option value="INCOMING">{t('وارد', 'Incoming')}</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="rd-party" className="label">{t('الجهة', 'Party')}</label>
                  <input id="rd-party" className="field" dir="auto" value={details.party} onChange={e => set('party', e.target.value)}
                    placeholder={t(`افتراضيا: ${r.department.name}`, `Default: ${r.department.name}`)} />
                </div>
                <div>
                  <span className="label">{t('تاريخ الرسالة', 'Letter date')}</span>
                  <DateInput value={details.letterDate} onChange={v => set('letterDate', v)} ariaLabel={t('تاريخ الرسالة', 'Letter date')} />
                </div>
              </div>
              <div>
                <label htmlFor="rd-subject" className="label">{t('الموضوع', 'Subject')}</label>
                <input id="rd-subject" className="field" dir="auto" value={details.subject} onChange={e => set('subject', e.target.value)} />
              </div>
              <div>
                <label htmlFor="rd-notes" className="label">{t('ملاحظات', 'Notes')}</label>
                <textarea id="rd-notes" className="field !min-h-20" rows={2} dir="auto" value={details.notes} onChange={e => set('notes', e.target.value)} />
              </div>
              <div className="flex justify-end">
                <button type="button" className="btn btn-quiet" onClick={saveDetails} disabled={!dirty || !!busy}>
                  <Save className="w-4 h-4" aria-hidden="true" />{busy === 'save' ? t('جار الحفظ...', 'Saving...') : dirty ? t('حفظ البيانات', 'Save details') : t('محفوظ', 'Saved')}
                </button>
              </div>
            </section>
          )}

          {/* What I can do now */}
          {anyAction && (
            <section className="sheet p-5 sm:p-6" aria-labelledby="act-h">
              <h2 id="act-h" className="text-base font-bold text-ink">
                {can.submit ? t('الإرسال', 'Send') : can.forward ? t('مراجعة مراقبة الوثائق', 'Document Control review') : can.approve ? t(`اعتماد ${tag}`, `${tag} approval`) : can.finalize ? t('الاعتماد النهائي', 'Final approval') : t('الإجراءات', 'Actions')}
              </h2>
              <p className="text-sm text-text-muted mt-0.5">
                {can.submit ? (details.confidential
                  ? t(`يذهب إلى معتمِد ${tag} مباشرة دون مراقبة الوثائق.`, `Goes straight to the ${tag} approver, without Document Control.`)
                  : t('يذهب أولا إلى مراقبة الوثائق للمراجعة والتنظيم.', 'Goes first to Document Control to be reviewed and organised.'))
                  : can.forward ? t(`راجع المستند ونظّمه، ثم أحِله إلى معتمِد ${tag}.`, `Review and organise the document, then pass it to the ${tag} approver.`)
                    : can.approve ? (r.confidential ? t('عند الاعتماد يُؤرشف في مجلد صاحب الطلب كمستند سري.', 'On approval it is archived in the requester’s folder as confidential.') : t('اعتمد المستند بناء على محتواه. بعدها يعود إلى مراقبة الوثائق للاعتماد النهائي.', 'Approve the document on its content. It then goes back to Document Control for final approval.'))
                      : can.finalize ? t('الاعتماد النهائي يؤرشف المستند في مجلد صاحب الطلب ومجلد مراقبة الوثائق.', 'Final approval archives the document in the requester’s folder and the Document Control folder.') : ''}
              </p>
              <label htmlFor="act-note" className="label mt-4">{can.return || can.reject ? t('ملاحظة (مطلوبة عند الإعادة أو الرفض)', 'Note (required to return or reject)') : t('ملاحظة (اختياري)', 'Note (optional)')}</label>
              <textarea id="act-note" className="field !min-h-20" rows={2} maxLength={1000} dir="auto" value={note} onChange={e => setNote(e.target.value)} />
              <div className="mt-4 flex flex-col-reverse sm:flex-row sm:flex-wrap gap-2 sm:justify-end">
                {can.cancel && button('cancel', t('سحب الطلب', 'Withdraw'), 'btn-quiet', Undo2, true)}
                {can.reject && button('reject', t('رفض', 'Reject'), 'btn-danger', X, true)}
                {can.return && button('return', t('إعادة للتعديل', 'Return for changes'), 'btn-quiet', Undo2)}
                {can.submit && button('submit', details.confidential ? t(`إرسال لمعتمِد ${tag}`, `Send to the ${tag} approver`) : t('إرسال إلى مراقبة الوثائق', 'Send to Document Control'), 'btn-primary sm:min-w-48', Send)}
                {can.forward && button('forward', t(`إحالة لمعتمِد ${tag}`, `Pass to the ${tag} approver`), 'btn-primary sm:min-w-48', Send)}
                {can.approve && button('approve', r.confidential ? t('اعتماد وأرشفة', 'Approve & archive') : t('اعتماد', 'Approve'), 'btn-success sm:min-w-40', Check)}
                {can.finalize && button('finalize', t('اعتماد نهائي وأرشفة', 'Final approval & archive'), 'btn-success sm:min-w-48', Check)}
              </div>
            </section>
          )}
        </div>

        {/* Summary and history */}
        <aside className="space-y-6">
          <section className="sheet p-5" aria-labelledby="sum-h">
            <h2 id="sum-h" className="text-sm font-bold text-ink mb-3">{t('بيانات الطلب', 'Request')}</h2>
            <dl className="space-y-2.5 text-sm">
              {([
                [t('النوع', 'Kind'), kindText(r)],
                [t('نوع المستند', 'Document type'), `${r.documentType.name} (${r.documentType.code})`],
                [t('المستوى', 'Level'), `${tag} · ${r.tGroup.name}`],
                [t('الإدارة', 'Department'), r.department.name],
                [t('صاحب الطلب', 'Requester'), who(r.requestedBy)],
                [t('بدأ', 'Started'), when(r.createdAt)],
                [t('المجلد', 'Folder'), folderName || (r.confidential ? '—' : t('مراقبة الوثائق فقط', 'Document Control only'))],
                ...(r.decidedBy ? [[t('معتمِد T', 'T approver'), who(r.decidedBy)]] : []),
              ] as [string, string][]).map(([k, v]) => (
                <div key={k} className="grid grid-cols-[7.5rem_1fr] gap-2">
                  <dt className="text-text-muted">{k}</dt>
                  <dd className="text-ink font-medium min-w-0 break-words" dir="auto">{v}</dd>
                </div>
              ))}
            </dl>
            {r.note && (
              <p className="mt-4 text-sm bg-iph-gold-cream border border-iph-gold-light/70 rounded-lg px-3 py-2" dir="auto">
                <span className="block text-xs font-semibold text-seal-text mb-0.5">{t('ملاحظة صاحب الطلب', 'Requester’s note')}</span>{r.note}
              </p>
            )}
          </section>

          <section className="sheet p-5" aria-labelledby="his-h">
            <h2 id="his-h" className="text-sm font-bold text-ink mb-3">{t('السجل', 'History')}</h2>
            <ol className="space-y-3">
              {r.steps.map(s => (
                <li key={s.id} className="grid grid-cols-[10px_1fr] gap-3">
                  <span className={`mt-1.5 h-2.5 w-2.5 rounded-full ${s.action === 'REJECT' ? 'bg-rose-600' : s.action === 'RETURN' ? 'bg-amber-500' : s.action === 'ARCHIVE' || s.action === 'FINALIZE' || s.action === 'APPROVE' ? 'bg-emerald-600' : 'bg-iph-gold-base'}`} aria-hidden="true" />
                  <div className="min-w-0 text-sm">
                    <p className="text-ink"><b className="font-semibold">{who(s.user)}</b> · {ACTION_TEXT[s.action] || s.action}{s.action === 'ARCHIVE' && s.note ? ` ${s.note}` : ''}</p>
                    {s.note && s.action !== 'ARCHIVE' && <p className="text-text-muted mt-0.5 break-words" dir="auto">{s.note}</p>}
                    <p className="text-xs text-text-muted mt-0.5">{when(s.createdAt)}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </aside>
      </div>

      {letterOpen && r.document && (
        <ArchiveLetter
          doc={{ id: r.document.id, code: r.document.code, title: r.title, documentType: { name: r.documentType.name } }}
          flowRequestId={r.id}
          onClose={() => setLetterOpen(false)}
          onAttached={data => { take(data); flowChanged(); }}
        />
      )}
    </div>
  );
};

export default RequestDetail;
