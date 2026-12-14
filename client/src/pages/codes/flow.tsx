// Shared pieces of the code workflow (مسار الاعتماد): stages, their names, and the path picture.
import { Archive, FileCheck2, FilePen, Lock, ShieldCheck, Stamp } from 'lucide-react';
import { t, locale } from '../../i18n';

export type Stage = 'DRAFT' | 'DC_REVIEW' | 'T_APPROVAL' | 'DC_FINAL' | 'DONE' | 'REJECTED' | 'CANCELLED';
type Person = { id: number; name: string | null; email: string };

export type FlowFile = { id: number; originalName: string; mimeType: string; size: number; stage: Stage; createdAt: string; uploadedBy: Person };
export type FlowStep = { id: number; action: string; stage: Stage; note: string | null; createdAt: string; user: Person };
export type FlowRequest = {
  id: number;
  kind: 'NEW' | 'MAJOR' | 'MINOR';
  title: string;
  note: string | null;
  reason: string | null;
  stage: Stage;
  confidential: boolean;
  createdAt: string;
  updatedAt: string;
  folderId: number | null;
  folder: { id: number; name: string } | null;
  archiveData: { mailType?: 'INCOMING' | 'OUTGOING'; party?: string | null; subject?: string | null; notes?: string | null; letterDate?: string | null } | null;
  documentType: { id: number; name: string; code: string };
  tGroup: { id: number; name: string; value: number };
  department: { id: number; name: string; shortcut: string };
  requestedBy: Person;
  decidedBy: Person | null;
  document: { id: number; code: string; title: string; status: string; archiveRecordId: number | null } | null;
  sourceDocument: { id: number; code: string } | null;
  files: FlowFile[];
  steps: FlowStep[];
  can: { edit: boolean; files: boolean; submit: boolean; forward: boolean; approve: boolean; finalize: boolean; return: boolean; reject: boolean; cancel: boolean };
};

export const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
export const flowChanged = () => window.dispatchEvent(new Event('code-requests-changed'));
export const when = (iso: string) => new Date(iso).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
export const who = (p: Person | null | undefined) => (p ? p.name || p.email : '');
export const sizeText = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

export const STAGE: Record<Stage, { label: string; cls: string }> = {
  DRAFT: { label: t('عند صاحب الطلب', 'With the requester'), cls: 'bg-slate-100 text-slate-700 ring-slate-200' },
  DC_REVIEW: { label: t('مراجعة مراقبة الوثائق', 'Document Control review'), cls: 'bg-sky-50 text-sky-800 ring-sky-200' },
  T_APPROVAL: { label: t('اعتماد مستوى T', 'T-level approval'), cls: 'bg-amber-50 text-amber-800 ring-amber-200' },
  DC_FINAL: { label: t('الاعتماد النهائي — مراقبة الوثائق', 'Final — Document Control'), cls: 'bg-indigo-50 text-indigo-800 ring-indigo-200' },
  DONE: { label: t('مؤرشف', 'Archived'), cls: 'bg-emerald-50 text-emerald-800 ring-emerald-200' },
  REJECTED: { label: t('مرفوض', 'Rejected'), cls: 'bg-rose-50 text-rose-800 ring-rose-200' },
  CANCELLED: { label: t('مسحوب', 'Withdrawn'), cls: 'bg-slate-100 text-slate-500 ring-slate-200' },
};

// "Returned" is a draft that a reviewer sent back with a reason.
export const stageLabel = (r: Pick<FlowRequest, 'stage' | 'reason'>) =>
  r.stage === 'DRAFT' && r.reason ? t('أُعيد للتعديل', 'Returned for changes') : STAGE[r.stage].label;
export const stageCls = (r: Pick<FlowRequest, 'stage' | 'reason'>) =>
  r.stage === 'DRAFT' && r.reason ? 'bg-rose-50 text-rose-800 ring-rose-200' : STAGE[r.stage].cls;

export const ACTION_TEXT: Record<string, string> = {
  CREATE: t('حجز الرمز وبدء المسار', 'Reserved the code'),
  FILE_ADD: t('أرفق ملفا', 'Attached a file'),
  FILE_REMOVE: t('أزال ملفا', 'Removed a file'),
  SUBMIT: t('أرسل الطلب', 'Sent the request'),
  FORWARD: t('راجع وأحال للاعتماد', 'Reviewed and passed on for approval'),
  APPROVE: t('اعتمد', 'Approved'),
  FINALIZE: t('اعتمد نهائيا', 'Gave final approval'),
  RETURN: t('أعاد للتعديل', 'Returned for changes'),
  REJECT: t('رفض', 'Rejected'),
  CANCEL: t('سحب الطلب', 'Withdrew the request'),
  ARCHIVE: t('أُرشف في', 'Archived in'),
};

export const kindText = (r: Pick<FlowRequest, 'kind' | 'sourceDocument'>) =>
  r.kind === 'NEW' ? t('رمز جديد', 'New code')
    : r.kind === 'MAJOR' ? t(`إصدار رئيسي من ${r.sourceDocument?.code || ''}`, `Major version of ${r.sourceDocument?.code || ''}`)
      : t(`مراجعة فرعية من ${r.sourceDocument?.code || ''}`, `Minor revision of ${r.sourceDocument?.code || ''}`);

// The stops of a workflow, in order.
export const pathOf = (confidential: boolean, direct = false): { stage: Stage; label: string; icon: typeof FilePen }[] => {
  const draft = { stage: 'DRAFT' as Stage, label: t('صاحب الطلب', 'Requester'), icon: FilePen };
  const done = { stage: 'DONE' as Stage, label: confidential ? t('مجلدك فقط', 'Your folder only') : t('الأرشيف', 'Archive'), icon: Archive };
  if (confidential) return direct ? [draft, done] : [draft, { stage: 'T_APPROVAL', label: t('معتمِد T', 'T approver'), icon: Stamp }, done];
  return [
    draft,
    { stage: 'DC_REVIEW', label: t('مراقبة الوثائق', 'Document Control'), icon: FileCheck2 },
    { stage: 'T_APPROVAL', label: t('معتمِد T', 'T approver'), icon: Stamp },
    { stage: 'DC_FINAL', label: t('اعتماد نهائي', 'Final approval'), icon: ShieldCheck },
    done,
  ];
};

// Small picture of where the document will go, shown before the code is reserved.
export const FlowPath = ({ confidential, t: tLevel, direct }: { confidential: boolean; t?: number; direct?: boolean }) => {
  const stops = pathOf(confidential, direct);
  return (
    <div className="mt-3 rounded-xl border border-rule bg-sheet px-3 py-2.5">
      <p className="text-xs font-semibold text-text-muted mb-2 flex items-center gap-1.5">
        {confidential && <Lock className="w-3.5 h-3.5 text-rose-700" aria-hidden="true" />}
        {direct
          ? t('سري، وأنت تنشر هذا المستوى مباشرة: يُؤرشف في مجلدك عند الإرسال.', 'Confidential, and you publish this level directly: archived in your folder when sent.')
          : confidential
            ? t(`مسار المستند السري${tLevel ? ` (T${tLevel})` : ''}`, `Confidential path${tLevel ? ` (T${tLevel})` : ''}`)
            : t(`مسار المستند${tLevel ? ` (T${tLevel})` : ''}: يُحفظ في مجلدك ومجلد مراقبة الوثائق`, `Path${tLevel ? ` (T${tLevel})` : ''}: kept in your folder and the Document Control folder`)}
      </p>
      <ol className="flex flex-wrap items-center gap-y-1.5 text-xs">
        {stops.map((s, i) => {
          const Icon = s.icon;
          return (
            <li key={s.stage + i} className="flex items-center">
              <span className="inline-flex items-center gap-1 rounded-full bg-paper ring-1 ring-rule px-2 py-1 font-medium text-ink whitespace-nowrap">
                <Icon className="w-3.5 h-3.5 text-seal-text" aria-hidden="true" />{s.label}
              </span>
              {i < stops.length - 1 && <span className="mx-1 text-text-muted rtl:rotate-180" aria-hidden="true">→</span>}
            </li>
          );
        })}
      </ol>
    </div>
  );
};

// Progress through the path, for the request page.
export const Stepper = ({ r }: { r: FlowRequest }) => {
  const stops = pathOf(r.confidential);
  const ended = r.stage === 'REJECTED' || r.stage === 'CANCELLED';
  const at = ended ? -1 : stops.findIndex(s => s.stage === r.stage);
  return (
    <ol className="sheet px-4 py-4 sm:px-6 flex items-start gap-1 overflow-x-auto" aria-label={t('مراحل المسار', 'Workflow stages')}>
      {stops.map((s, i) => {
        const Icon = s.icon;
        const done = r.stage === 'DONE' || (at >= 0 && i < at);
        const current = i === at && r.stage !== 'DONE';
        return (
          <li key={s.stage} className="flex-1 min-w-[84px] flex flex-col items-center text-center relative" aria-current={current ? 'step' : undefined}>
            {i > 0 && <span className={`absolute top-[18px] h-0.5 end-1/2 w-full -z-0 ${done || current ? 'bg-iph-gold-base' : 'bg-rule'}`} aria-hidden="true" />}
            <span className={`relative z-10 h-9 w-9 rounded-full flex items-center justify-center ring-4 ring-sheet transition-colors ${
              current ? 'bg-ink text-white' : done ? 'bg-iph-gold-base text-iph-burgundy-active' : ended ? 'bg-slate-100 text-slate-400' : 'bg-paper text-text-muted ring-1'}`}>
              <Icon className="w-4 h-4" aria-hidden="true" />
            </span>
            <span className={`mt-1.5 text-[11.5px] leading-tight ${current ? 'font-bold text-ink' : 'text-text-muted'}`}>{s.label}</span>
          </li>
        );
      })}
    </ol>
  );
};
