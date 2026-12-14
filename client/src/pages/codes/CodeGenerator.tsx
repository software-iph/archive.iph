import { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { Link, useNavigate } from 'react-router-dom';
import { Check, FilePlus2, FileText, KeyRound, Lock, Send, ShieldCheck } from 'lucide-react';
import SearchableSelect from '../../components/SearchableSelect';
import { apiError } from '../../api';
import { t } from '../../i18n';
import { FlowPath } from './flow';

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
  const navigate = useNavigate();
  // T levels this person publishes directly (a confidential code of these levels skips the T approver).
  const [publishT, setPublishT] = useState<number[] | null>(null);
  const [note, setNote] = useState('');
  // Chosen from the start: a confidential document skips Document Control and is seen only by
  // the requester and the approver.
  const [confidential, setConfidential] = useState(false);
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
      setGeneratedCode('');
    } catch (err) {
      setError(apiError(err, t('تعذرت معاينة الرمز.', 'Could not preview the code.')));
    } finally {
      setLoading(false);
    }
  };

  // Reserves the code (status DRAFT) and opens its workflow page.
  const startFlow = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await axios.post(`/api/code-requests`,
        { documentTypeId: selectedType, title, departmentId: selectedDepartment, note, confidential },
        { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } }
      );
      window.dispatchEvent(new Event('code-requests-changed'));
      navigate(`/codes/requests/${res.data.id}`);
    } catch (err) {
      setError(apiError(err, t('تعذر حجز الرمز. حاول مرة أخرى.', 'Could not reserve the code. Please try again.')));
    } finally {
      setLoading(false);
    }
  };

  const step = previewCode ? 2 : 1;
  const chosenType = docTypes.find(d => String(d.id) === String(selectedType));
  const tValue: number | undefined = chosenType?.tGroup?.value;
  const confidentialDirect = confidential && !!chosenType && !!publishT?.includes(chosenType.tGroupId);
  const steps = [t('البيانات', 'Details'), t('المعاينة', 'Preview'), t('مسار الاعتماد', 'Workflow')];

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
  const state = previewCode ? 'preview' : 'draft';

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1 className="page-title">{t('إنشاء رمز مستند', 'Generate a document code')}</h1>
          <p className="page-lead">{t('اختر الإدارة ونوع المستند، راجع الرمز، ثم احجزه ليبدأ مسار اعتماده.', 'Choose the department and document type, check the code, then reserve it to start its workflow.')}</p>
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

          <label className="flex items-start gap-3 rounded-xl border border-rule bg-paper/60 px-4 py-3 cursor-pointer has-[:checked]:border-rose-300 has-[:checked]:bg-rose-50/60">
            <input type="checkbox" className="mt-1 h-4 w-4 accent-rose-700" checked={confidential}
              disabled={!!previewCode} onChange={e => setConfidential(e.target.checked)} />
            <span className="min-w-0">
              <span className="flex items-center gap-1.5 font-semibold text-ink"><Lock className="w-4 h-4 text-rose-700" aria-hidden="true" />{t('مستند سري', 'Confidential document')}</span>
              <span className="block text-xs text-text-muted mt-0.5 leading-relaxed">{t('لا يمر بمراقبة الوثائق ولا يُحفظ عندها. يراه صاحب الطلب ومعتمِد المستوى T فقط.',
                'It does not go to Document Control and is not kept there. Only the requester and the T approver see it.')}</span>
            </span>
          </label>
          {chosenType && !previewCode && <FlowPath confidential={confidential} t={tValue} direct={confidentialDirect} />}

          {!previewCode && !generatedCode && (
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
          <div className="relative overflow-hidden rounded-[18px] p-6 sm:p-8 ruled-ink text-white">
            <div className="flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-iph-gold-base">
                <KeyRound className="w-4 h-4" aria-hidden="true" />
                {state === 'preview' ? t('معاينة — لم يُحجز بعد', 'Preview — not reserved yet') : t('رمز المستند', 'Document code')}
              </span>
              {state === 'draft' && <span className="text-xs text-iph-gold-light/70 tabular-nums">{filled}/{PARTS.length}</span>}
              {confidential && <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 text-rose-100 ring-1 ring-rose-300/30 px-2 py-0.5 text-[11px] font-bold"><Lock className="w-3 h-3" aria-hidden="true" />{t('سري', 'Confidential')}</span>}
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

            {state === 'preview' && (
              <div className="mt-7 rounded-2xl border-[1.5px] border-dashed border-white/25 bg-white/[0.06] px-4 py-4 text-center">
                <p className="code-mono text-xl sm:text-2xl text-white break-all">{previewCode}</p>
                {title && <p className="text-sm text-white/70 mt-2" dir="auto">{title}</p>}
              </div>
            )}

            {state === 'draft' && (
              <p className="mt-6 text-sm text-iph-gold-light/80 leading-relaxed">
                {t('يحدد الخادم رقم التسلسل عند المعاينة، وهو التالي المتاح لهذه الإدارة ونوع المستند في هذه السنة.',
                  'The serial number is set by the server at preview: the next free number for this department and type this year.')}
              </p>
            )}
          </div>

          {state === 'preview' && (
            <div className="sheet mt-4 p-5 fade-in">
              <p className="font-semibold text-ink">{t('حجز الرمز وبدء مسار الاعتماد', 'Reserve the code and start its workflow')}</p>
              <p className="text-sm text-text-muted mt-1">{t('يُحجز الرمز باسمك الآن ليُكتب في المستند. بعدها تملأ النموذج أو ترفع المستند وترسله.',
                'The code is reserved in your name now so it can go in the document. Then you fill the form or upload the document and send it.')}</p>
              <FlowPath confidential={confidential} t={tValue} direct={confidentialDirect} />
              <label htmlFor="gen-note" className="label mt-4">{t('ملاحظة للمراجعين (اختياري)', 'Note for the reviewers (optional)')}</label>
              <textarea id="gen-note" className="field !min-h-20" rows={2} maxLength={500} value={note} onChange={e => setNote(e.target.value)}
                placeholder={t('لماذا تحتاج هذا المستند؟', 'Why do you need this document?')} />
              <div className="mt-4 flex flex-col-reverse sm:flex-row gap-2 sm:gap-3">
                <button type="button" onClick={() => setPreviewCode('')} disabled={loading} className="btn btn-quiet sm:min-w-32">
                  {t('إلغاء', 'Cancel')}
                </button>
                <button type="button" onClick={startFlow} disabled={loading} className="btn btn-primary flex-1">
                  <Send className="w-4 h-4" aria-hidden="true" />
                  {loading ? t('جار الحجز...', 'Reserving...') : t('حجز الرمز والمتابعة', 'Reserve the code & continue')}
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
    </div>
  );
};

export default CodeGenerator;
