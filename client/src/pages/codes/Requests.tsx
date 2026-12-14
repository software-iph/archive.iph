import { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, ClipboardCheck, FilePlus2, Lock, Paperclip } from 'lucide-react';
import { apiError, currentUser } from '../../api';
import { t, isAr } from '../../i18n';
import { auth, kindText, stageCls, stageLabel, when, who, type FlowRequest } from './flow';

type Tab = 'action' | 'mine' | 'all';

// Every code goes through its workflow here: the requester's drafts, Document Control's review and
// final approval, and the T approver's decision. Each person sees what waits for them first.
const Requests = () => {
  const me = currentUser();
  const [mine, setMine] = useState<FlowRequest[] | null>(null);
  const [queue, setQueue] = useState<FlowRequest[]>([]);
  const [all, setAll] = useState<FlowRequest[] | null>(null);
  const [reviewer, setReviewer] = useState(false);
  const [tab, setTab] = useState<Tab>('action');
  const [error, setError] = useState('');

  useEffect(() => {
    const load = async () => {
      try {
        const [m, q, a] = await Promise.all([
          axios.get('/api/code-requests', auth()),
          axios.get('/api/code-requests', { ...auth(), params: { scope: 'queue' } }),
          axios.get('/api/code-requests', { ...auth(), params: { scope: 'all' } }),
        ]);
        setMine(m.data);
        setQueue(q.data);
        setAll(a.data);
        const archiveMe = await axios.get('/api/archive/me', auth()).catch(() => null);
        setReviewer(!!archiveMe?.data?.documentControl || me?.role === 'ADMIN');
      } catch (err) {
        setError(apiError(err, t('تعذر تحميل الطلبات', 'Could not load the requests')));
        setMine([]);
      }
    };
    load();
  }, []);

  // Waiting for me: reviews / approvals, plus my own drafts (new or returned).
  const action = useMemo(() => {
    const drafts = (mine || []).filter(r => r.stage === 'DRAFT');
    const ids = new Set(queue.map(r => r.id));
    return [...queue, ...drafts.filter(r => !ids.has(r.id))];
  }, [mine, queue]);
  const shown = tab === 'action' ? action : tab === 'mine' ? mine || [] : all || [];
  const Chevron = isAr ? ChevronLeft : ChevronRight;

  const tabBtn = (key: Tab, label: string, count?: number) => (
    <button type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
      className={`inline-flex items-center gap-2 h-10 px-4 rounded-xl text-sm font-semibold transition-colors ${
        tab === key ? 'bg-ink text-white' : 'text-text-muted hover:bg-iph-gold-cream hover:text-ink'}`}>
      {label}
      {count !== undefined && <span className={`min-w-5 h-5 px-1.5 rounded-full text-[11px] leading-5 tabular-nums ${tab === key ? 'bg-iph-gold-base text-iph-burgundy-active' : 'bg-rule text-text-muted'}`}>{count}</span>}
    </button>
  );

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1 className="page-title">{t('مسار الاعتماد', 'Workflow')}</h1>
          <p className="page-lead">{reviewer
            ? t('كل رمز جديد يمر بمراقبة الوثائق ثم معتمِد المستوى T ثم الاعتماد النهائي قبل أرشفته. المستندات السرية تذهب لمعتمِد T فقط.',
              'Every new code goes to Document Control, then the T approver, then final approval before it is archived. Confidential documents go to the T approver only.')
            : t('طلباتك وحالة كل منها. املأ النموذج أو ارفع المستند ثم أرسله، وتابع مراحله حتى الأرشفة.',
              'Your requests and where each one stands. Fill the form or upload the document, send it, and follow it until it is archived.')}</p>
        </div>
        {me?.canCode && (
          <Link to="/codes/new" className="btn btn-primary self-start sm:self-auto">
            <FilePlus2 className="w-4 h-4" aria-hidden="true" />{t('رمز جديد', 'New code')}
          </Link>
        )}
      </header>

      <div className="flex flex-wrap items-center gap-1.5 mb-5" role="tablist">
        {tabBtn('action', t('بانتظار إجرائي', 'Waiting for me'), action.length)}
        {tabBtn('mine', t('طلباتي', 'My requests'), mine?.length)}
        {reviewer && tabBtn('all', t('كل الطلبات', 'All requests'), all?.length)}
      </div>

      {error && <div className="mb-4 p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-sm" role="alert">{error}</div>}

      {mine === null ? (
        <p className="text-center text-text-muted py-16">{t('جار التحميل...', 'Loading...')}</p>
      ) : shown.length === 0 ? (
        <div className="sheet py-16 px-6 text-center">
          <span className="mx-auto mb-4 h-14 w-14 rounded-2xl bg-iph-gold-cream ring-1 ring-iph-gold-light flex items-center justify-center">
            <ClipboardCheck className="w-6 h-6 text-seal-text" aria-hidden="true" />
          </span>
          <p className="text-base font-semibold text-slate-700">{tab === 'action' ? t('لا شيء ينتظرك الآن', 'Nothing is waiting for you') : t('لا توجد طلبات بعد', 'No requests yet')}</p>
          {me?.canCode && <p className="text-sm text-slate-500 mt-1">{t('يبدأ الطلب من «إنشاء رمز»: يُحجز الرمز ثم ترفق المستند وترسله.', 'A request starts from “Generate code”: the code is reserved, then you attach the document and send it.')}</p>}
        </div>
      ) : (
        <ul className="sheet divide-y divide-rule overflow-hidden">
          {shown.map(r => (
            <li key={r.id}>
              <Link to={`/codes/requests/${r.id}`} className="flex items-center gap-3 sm:gap-4 px-4 sm:px-5 py-3.5 hover:bg-iph-gold-cream/60 focus-visible:bg-iph-gold-cream/60 transition-colors">
                <span className="code-mono text-xs font-bold px-2 py-1 rounded-md bg-ink text-iph-gold-light shrink-0">T{r.tGroup.value}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 min-w-0">
                    {r.confidential && <Lock className="w-3.5 h-3.5 text-rose-700 shrink-0" aria-label={t('سري', 'Confidential')} />}
                    <span className="font-semibold text-ink truncate" dir="auto">{r.title}</span>
                  </span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-text-muted">
                    {r.document && <span className="code-mono text-ink/80" dir="ltr">{r.document.code}</span>}
                    <span>{kindText(r)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{who(r.requestedBy)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{when(r.updatedAt)}</span>
                    {r.files.length > 0 && <span className="inline-flex items-center gap-0.5"><Paperclip className="w-3 h-3" aria-hidden="true" />{r.files.length}</span>}
                  </span>
                  <span className={`sm:hidden mt-1.5 inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold ring-1 ring-inset ${stageCls(r)}`}>{stageLabel(r)}</span>
                </span>
                <span className={`hidden sm:inline-flex px-2.5 py-1 rounded-full text-xs font-bold ring-1 ring-inset whitespace-nowrap ${stageCls(r)}`}>{stageLabel(r)}</span>
                <Chevron className="w-4 h-4 text-text-muted shrink-0" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default Requests;
