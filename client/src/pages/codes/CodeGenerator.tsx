import { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { Archive, Check, CheckCircle2, Clock, Copy, FilePlus2, FileText, KeyRound, RotateCcw, Send, ShieldCheck } from 'lucide-react';
import SearchableSelect from '../../components/SearchableSelect';
import { apiError } from '../../api';
import { t } from '../../i18n';
import ArchiveLetter, { useArchiveFolders, type CodeDoc } from './ArchiveLetter';

type Dept = { id: number; name: string; shortcut: string; divisionId: number; levelId: number };

// The parts of a document code, in order: L3-IPH-POA-EDD-DTD-26-0003-1.0
const PARTS = [
  { key: 'level', label: t('المستوى', 'Level') },
  { key: 'company', label: t('الشركة', 'Company') },
  { key: 'type', label: t('النوع', 'Type') },
  { key: 'division', label: t('الإضافة', 'Additional') },
  { key: 'department', label: t('الإدارة', 'Department') },
  { key: 'year', label: t('السنة', 'Year') },
  { key: 'serial', label: t('التسلسل', 'Serial') },
  { key: 'version', label: t('الإصدار', 'Version') },
] as const;

const CodeGenerator = () => {
  const [docTypes, setDocTypes] = useState<any[]>([]);
  const [selectedType, setSelectedType] = useState('');
  const [title, setTitle] = useState('');
  const [previewCode, setPreviewCode] = useState('');
  const [generatedCode, setGeneratedCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [userDepartments, setUserDepartments] = useState<Dept[]>([]);
  const [selectedDepartment, setSelectedDepartment] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  // The saved code, for "archive it"
  const [savedDoc, setSavedDoc] = useState<CodeDoc | null>(null);
  const [archiving, setArchiving] = useState(false);
  const [archived, setArchived] = useState(false);
  const { writable } = useArchiveFolders();
  // T levels this person publishes directly; any other T is sent for approval.
  const [publishT, setPublishT] = useState<number[] | null>(null);
  const [needsApproval, setNeedsApproval] = useState(false);
  const [note, setNote] = useState('');
  const [requested, setRequested] = useState(false);
  // Only used to show the parts of the code while the form is filled in.
  const [levels, setLevels] = useState<any[]>([]);
  const [divisions, setDivisions] = useState<any[]>([]);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
        const [docsRes, userRes] = await Promise.all([
          axios.get(`/api/document-types`, { headers }),
          axios.get(`/api/users/me`, { headers })
        ]);
        setDocTypes(docsRes.data);
        setPublishT(userRes.data?.publishTGroupIds || []);
        const depts = userRes.data?.departments || [];
        setUserDepartments(depts);
        if (depts.length === 1) setSelectedDepartment(depts[0].id.toString());
        Promise.all([axios.get('/api/levels', { headers }), axios.get('/api/divisions', { headers })])
          .then(([l, d]) => { setLevels(l.data); setDivisions(d.data); })
          .catch(() => {});
      } catch (err) {
        setError(apiError(err, t('تعذر تحميل إداراتك وأنواع المستندات.', 'Could not load your departments and document types.')));
      }
    };
    fetchData();
  }, []);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await axios.post(`/api/generate-code`,
        { documentTypeId: selectedType, title, departmentId: selectedDepartment, preview: true },
        { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } }
      );
      setPreviewCode(res.data.previewCode);
      setNeedsApproval(!!res.data.needsApproval);
      setGeneratedCode('');
    } catch (err) {
      setError(apiError(err, t('تعذرت معاينة الرمز.', 'Could not preview the code.')));
    } finally {
      setLoading(false);
    }
  };

  const handleConfirm = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await axios.post(`/api/generate-code`,
        { documentTypeId: selectedType, title, departmentId: selectedDepartment, preview: false },
        { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } }
      );
      setGeneratedCode(res.data.document.code);
      setSavedDoc({ ...res.data.document, documentType: docTypes.find(d => String(d.id) === String(selectedType)) || null });
      setArchived(false);
      setPreviewCode('');
    } catch (err) {
      setError(apiError(err, t('تعذر حفظ الرمز. حاول مرة أخرى.', 'Could not save the code. Please try again.')));
    } finally {
      setLoading(false);
    }
  };

  const sendRequest = async () => {
    setLoading(true);
    setError('');
    try {
      await axios.post(`/api/code-requests`,
        { documentTypeId: selectedType, title, departmentId: selectedDepartment, note },
        { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } }
      );
      setRequested(true);
      window.dispatchEvent(new Event('code-requests-changed'));
      setPreviewCode('');
    } catch (err) {
      setError(apiError(err, t('تعذر إرسال الطلب. حاول مرة أخرى.', 'Could not send the request. Please try again.')));
    } finally {
      setLoading(false);
    }
  };

  const startOver = () => {
    setGeneratedCode(''); setPreviewCode(''); setTitle(''); setSelectedType(''); setSavedDoc(null); setArchived(false);
    setRequested(false); setNote(''); setNeedsApproval(false);
  };

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(generatedCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* the code is selectable by hand */ }
  };

  const step = generatedCode || requested ? 3 : previewCode ? 2 : 1;
  const chosenType = docTypes.find(d => String(d.id) === String(selectedType));
  const typeNeedsApproval = !!chosenType && publishT !== null && !publishT.includes(chosenType.tGroupId);
  const steps = [t('البيانات', 'Details'), t('المعاينة', 'Preview'), t('الحفظ', 'Saved')];

  // Parts of the code: from the server's code once previewed, otherwise from the choices made so far.
  const parts = useMemo(() => {
    const code = generatedCode || previewCode;
    if (code) {
      const p = code.split('-');
      if (p.length === PARTS.length) return p;
    }
    const dept = userDepartments.find(d => String(d.id) === String(selectedDepartment));
    const level = dept && levels.find(l => l.id === dept.levelId);
    const division = dept && divisions.find(d => d.id === dept.divisionId);
    const type = docTypes.find(d => String(d.id) === String(selectedType));
    return [
      level ? `L${level.value}` : '',
      division?.company?.shortcut || '',
      type?.code || '',
      division?.shortcut || '',
      dept?.shortcut || '',
      new Date().getFullYear().toString().slice(-2),
      '',
      '1.0',
    ];
  }, [generatedCode, previewCode, userDepartments, selectedDepartment, levels, divisions, docTypes, selectedType]);

  const filled = parts.filter(Boolean).length;
  const ready = !!selectedType && !!title.trim() && !!selectedDepartment;
  const state = generatedCode ? 'saved' : requested ? 'requested' : previewCode ? 'preview' : 'draft';

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1 className="page-title">{t('إنشاء رمز مستند', 'Generate a document code')}</h1>
          <p className="page-lead">{t('اختر الإدارة ونوع المستند، راجع الرمز، ثم احفظه.', 'Choose the department and document type, check the code, then save it.')}</p>
        </div>
        <Link to="/codes" className="btn btn-quiet self-start sm:self-auto">
          <FileText className="w-4 h-4" aria-hidden="true" />{t('كل المستندات', 'All documents')}
        </Link>
      </header>

      {/* Progress */}
      <ol className="flex items-center gap-2 text-sm mb-6" aria-label={t('الخطوات', 'Progress')}>
        {steps.map((label, i) => {
          const n = i + 1;
          const done = n < step;
          const current = n === step;
          return (
            <li key={label} className="flex items-center gap-2 flex-1 last:flex-none" aria-current={current ? 'step' : undefined}>
              <span className={`h-8 w-8 shrink-0 rounded-full flex items-center justify-center font-semibold tabular-nums transition-colors ${
                current ? 'bg-ink text-white shadow-[0_6px_14px_-6px_rgba(84,28,44,0.8)]' : done ? 'bg-iph-gold-base text-iph-burgundy-active' : 'bg-sheet text-text-muted ring-1 ring-rule-strong'
              }`}>
                {done ? <Check className="w-4 h-4" aria-hidden="true" /> : n}
              </span>
              <span className={current ? 'text-ink font-semibold' : 'text-text-muted'}>{label}</span>
              {n < steps.length && <span className={`flex-1 h-0.5 mx-1 rounded-full ${done ? 'bg-iph-gold-base' : 'bg-rule'}`} aria-hidden="true" />}
            </li>
          );
        })}
      </ol>

      <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] gap-6 items-start">
        {/* Form */}
        <form onSubmit={handleGenerate} className="sheet p-5 sm:p-7 space-y-6">
          <div>
            <label htmlFor="gen-department" className="label">{t('الإدارة المنشئة', 'Generating department')}</label>
            <select
              id="gen-department"
              required
              className="field"
              value={selectedDepartment}
              onChange={e => setSelectedDepartment(e.target.value)}
            >
              <option value="" disabled>{t('اختر الإدارة لهذا المستند...', 'Select the department for this document...')}</option>
              {userDepartments.map(d => (
                <option key={d.id} value={d.id}>{d.name} ({d.shortcut})</option>
              ))}
            </select>
          </div>

          <div>
            <span className="label">{t('نوع المستند', 'Document type')}</span>
            <SearchableSelect
              className="w-full"
              placeholder={t('ابحث واختر نوع المستند...', 'Search and select a document type...')}
              value={selectedType}
              onChange={val => setSelectedType(val as string)}
              options={docTypes.map(type => ({
                value: type.id,
                label: `${type.name} (${type.code})`,
                group: type.tGroup ? `T${type.tGroup.value} - ${type.tGroup.name}` : undefined
              }))}
            />
            {typeNeedsApproval && (
              <p className="mt-2 flex items-start gap-1.5 text-xs font-medium text-amber-800">
                <Clock className="w-3.5 h-3.5 mt-px shrink-0" aria-hidden="true" />
                {t(`هذا النوع من المستوى T${chosenType.tGroup?.value ?? ''} يحتاج اعتماد مدير النظام. يُرسل طلبك ويُنشأ الرمز عند الاعتماد.`,
                  `This type is T${chosenType.tGroup?.value ?? ''} and needs the main admin's approval. Your request is sent and the code is made once approved.`)}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="gen-title" className="label">{t('عنوان المستند', 'Document title')}</label>
            <input
              id="gen-title"
              type="text"
              required
              placeholder={t('اكتب عنوانا واضحا لهذا المستند...', 'Enter a descriptive title for this document...')}
              className="field"
              value={title}
              onChange={e => setTitle(e.target.value)}
            />
          </div>

          {!previewCode && !generatedCode && !requested && (
            <button
              type="submit"
              disabled={loading || !ready}
              className="btn btn-primary w-full !min-h-12 text-base"
            >
              <ShieldCheck className="w-5 h-5" aria-hidden="true" />
              <span>{loading ? t('جار المعاينة...', 'Previewing...') : t('معاينة الرمز', 'Preview the code')}</span>
            </button>
          )}

          {error && (
            <div className="p-4 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-sm" role="alert">
              {error}
            </div>
          )}
        </form>

        {/* The code */}
        <section className="lg:sticky lg:top-[132px]" aria-live="polite">
          <div className={`relative overflow-hidden rounded-[18px] p-6 sm:p-8 transition-colors duration-300 ${
            state === 'saved' ? 'bg-[#0f4d39] text-white' : 'ruled-ink text-white'
          }`}>
            <div className="flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-iph-gold-base">
                <KeyRound className="w-4 h-4" aria-hidden="true" />
                {state === 'saved' ? t('تم الحفظ', 'Saved') : state === 'requested' ? t('بانتظار الاعتماد', 'Waiting for approval') : state === 'preview' ? (needsApproval ? t('معاينة — يحتاج اعتمادا', 'Preview — needs approval') : t('معاينة — لم يحفظ بعد', 'Preview — not saved yet')) : t('رمز المستند', 'Document code')}
              </span>
              {state === 'draft' && <span className="text-xs text-iph-gold-light/70 tabular-nums">{filled}/{PARTS.length}</span>}
              {state === 'saved' && <CheckCircle2 className="w-6 h-6 text-emerald-300" aria-hidden="true" />}
              {state === 'requested' && <Clock className="w-6 h-6 text-iph-gold-base" aria-hidden="true" />}
            </div>

            {/* Anatomy: every part of the code with its meaning */}
            <ol dir="ltr" className="mt-5 grid grid-cols-4 sm:grid-cols-8 gap-x-1.5 gap-y-4">
              {PARTS.map((p, i) => {
                const value = parts[i];
                return (
                  <li key={p.key} className="relative flex flex-col items-center min-w-0">
                    <span className={`code-mono w-full rounded-lg py-2 text-[15px] xl:text-[17px] leading-none text-center transition-colors duration-300 ${
                      value
                        ? state === 'draft' ? 'bg-white/10 text-white ring-1 ring-white/10' : 'bg-white text-ink'
                        : 'border border-dashed border-white/30 text-white/35'
                    } ${p.key === 'serial' && state === 'preview' ? '!bg-iph-gold-base !text-iph-burgundy-active' : ''}`}>
                      {value || (p.key === 'serial' ? '####' : '··')}
                    </span>
                    <span dir="auto" className="mt-1.5 text-[10.5px] font-medium text-iph-gold-light/80 truncate max-w-full">{p.label}</span>
                  </li>
                );
              })}
            </ol>

            {(state === 'preview' || state === 'saved') && (
              <div className="mt-7 rounded-2xl border-[1.5px] border-dashed border-white/25 bg-white/[0.06] px-4 py-4 text-center">
                <p className={`code-mono text-xl sm:text-2xl text-white break-all ${state === 'saved' ? 'select-all' : ''}`}>{generatedCode || previewCode}</p>
                {title && <p className="text-sm text-white/70 mt-2" dir="auto">{title}</p>}
              </div>
            )}

            {state === 'requested' && (
              <div className="mt-7 rounded-2xl border-[1.5px] border-dashed border-white/25 bg-white/[0.06] px-4 py-4 text-center">
                <p className="text-white font-semibold" dir="auto">{title}</p>
                <p className="text-sm text-iph-gold-light/80 mt-1.5">{t('يُحدد الرقم النهائي ويُحفظ الرمز عند الاعتماد.', 'The final number is set and the code saved when it is approved.')}</p>
              </div>
            )}

            {state === 'draft' && (
              <p className="mt-6 text-sm text-iph-gold-light/80 leading-relaxed">
                {t('يحدد الخادم رقم التسلسل عند المعاينة، وهو التالي المتاح لهذه الإدارة ونوع المستند في هذه السنة.',
                  'The serial number is set by the server at preview: the next free number for this department and type this year.')}
              </p>
            )}
          </div>

          {state === 'preview' && needsApproval && (
            <div className="sheet mt-4 p-5 fade-in">
              <p className="font-semibold text-ink">{t('هذا المستوى يحتاج اعتماد مدير النظام', 'This T level needs the main admin’s approval')}</p>
              <p className="text-sm text-text-muted mt-1">{t('أرسل الطلب الآن. عند الاعتماد يُنشأ الرمز باسمك ويظهر في «طلبات الاعتماد» وفي مستنداتك. قد يختلف رقم التسلسل عن المعاينة.',
                'Send the request now. Once approved, the code is made in your name and appears in “Approvals” and your documents. The serial may differ from this preview.')}</p>
              <label htmlFor="gen-note" className="label mt-4">{t('ملاحظة للمعتمِد (اختياري)', 'Note for the approver (optional)')}</label>
              <textarea id="gen-note" className="field !min-h-20" rows={2} maxLength={500} value={note} onChange={e => setNote(e.target.value)}
                placeholder={t('لماذا تحتاج هذا المستند؟', 'Why do you need this document?')} />
              <div className="mt-4 flex flex-col-reverse sm:flex-row gap-2 sm:gap-3">
                <button type="button" onClick={() => setPreviewCode('')} disabled={loading} className="btn btn-quiet sm:min-w-32">
                  {t('إلغاء', 'Cancel')}
                </button>
                <button type="button" onClick={sendRequest} disabled={loading} className="btn btn-primary flex-1">
                  <Send className="w-4 h-4" aria-hidden="true" />
                  {loading ? t('جار الإرسال...', 'Sending...') : t('إرسال للاعتماد', 'Send for approval')}
                </button>
              </div>
            </div>
          )}

          {state === 'requested' && (
            <div className="sheet mt-4 p-5 fade-in">
              <p className="font-semibold text-ink">{t('أُرسل طلبك للاعتماد', 'Your request was sent for approval')}</p>
              <p className="text-sm text-text-muted mt-1">{t('تتابع حالة الطلب من صفحة «طلبات الاعتماد». عند الاعتماد تجد الرمز هناك وفي مستنداتك.',
                'Follow it on the “Approvals” page. Once approved, the code is there and in your documents.')}</p>
              <div className="mt-4 flex flex-col sm:flex-row gap-2 sm:gap-3">
                <Link to="/codes/requests" className="btn btn-primary flex-1"><Clock className="w-4 h-4" aria-hidden="true" />{t('طلبات الاعتماد', 'Approvals')}</Link>
                <button type="button" onClick={startOver} className="btn btn-quiet flex-1">
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />{t('طلب أو رمز آخر', 'Another code')}
                </button>
              </div>
            </div>
          )}

          {state === 'preview' && !needsApproval && (
            <div className="sheet mt-4 p-5 fade-in">
              <p className="font-semibold text-ink">{t('هل تريد اعتماد هذا الرمز وحفظه؟', 'Do you want to approve and save this code?')}</p>
              <p className="text-sm text-text-muted mt-1">{t('بعد الحفظ يصبح الرمز مسجلا باسمك ولا يعطى لمستند آخر.', 'Once saved, the code is registered to you and never given to another document.')}</p>
              <div className="mt-4 flex flex-col-reverse sm:flex-row gap-2 sm:gap-3">
                <button type="button" onClick={() => setPreviewCode('')} disabled={loading} className="btn btn-quiet sm:min-w-32">
                  {t('إلغاء', 'Cancel')}
                </button>
                <button type="button" onClick={handleConfirm} disabled={loading} className="btn btn-success flex-1">
                  <Check className="w-4 h-4" aria-hidden="true" />
                  {loading ? t('جار الحفظ...', 'Saving...') : t('اعتماد وحفظ', 'Approve & save')}
                </button>
              </div>
            </div>
          )}

          {state === 'saved' && (
            <div className="sheet mt-4 p-5 fade-in">
              <p className="font-semibold text-emerald-800">{t('تم إنشاء الرمز وحفظه بنجاح', 'The code was generated and saved')}</p>
              <p className="text-sm text-text-muted mt-1">{archived
                ? t('تمت أرشفة هذا الرمز كرسالة صادرة.', 'This code was archived as an outgoing letter.')
                : t('انسخ الرمز لاستعماله، أو أرشفه مباشرة كرسالة في مجلدك.', 'Copy the code to use it, or archive it straight away as a letter in your folder.')}</p>
              <div className="mt-4 flex flex-col sm:flex-row gap-2 sm:gap-3">
                {writable.length > 0 && savedDoc && !archived && (
                  <button type="button" onClick={() => setArchiving(true)} className="btn btn-primary flex-1">
                    <Archive className="w-4 h-4" aria-hidden="true" />{t('أرشفة', 'Archive it')}
                  </button>
                )}
                <button type="button" onClick={copyCode} className={`btn ${writable.length > 0 && !archived ? 'btn-quiet' : 'btn-primary'} flex-1`}>
                  {copied ? <Check className="w-4 h-4" aria-hidden="true" /> : <Copy className="w-4 h-4" aria-hidden="true" />}
                  {copied ? t('تم النسخ', 'Copied') : t('نسخ الرمز', 'Copy code')}
                </button>
                <button
                  type="button"
                  onClick={startOver}
                  className="btn btn-quiet flex-1"
                >
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                  {t('إنشاء رمز آخر', 'Generate another')}
                </button>
              </div>
            </div>
          )}

          {state === 'draft' && userDepartments.length === 0 && !error && (
            <div className="mt-4 flex items-start gap-3 rounded-xl bg-iph-gold-cream border border-rule px-4 py-3 text-sm text-text-muted">
              <FilePlus2 className="w-5 h-5 text-seal-text shrink-0" aria-hidden="true" />
              {t('لا توجد إدارة مرتبطة بحسابك بعد. اطلب من مدير النظام إضافتك إلى إدارة.', 'No department is linked to your account yet. Ask the main admin to add you to one.')}
            </div>
          )}
        </section>
      </div>
      {archiving && savedDoc && (
        <ArchiveLetter doc={savedDoc} onClose={() => setArchiving(false)} onArchived={() => setArchived(true)} />
      )}
    </div>
  );
};

export default CodeGenerator;
