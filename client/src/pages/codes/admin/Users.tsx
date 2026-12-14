import { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { FileCheck2, FolderOpen, KeyRound, Mail, Pencil, Search, ShieldCheck, ShieldOff, Trash2, UserPlus } from 'lucide-react';
import Modal from '../../archive/Modal';
import { DirectorySearch, InviteDialog } from '../../archive/ArchiveUsers';
import {
  API, auth, errorText, fetchAuthOptions, formatDate,
  type ArchiveUser, type Folder, type FolderGrant, type InviteResult,
} from '../../archive/archiveApi';
import { t, isAr } from '../../../i18n';

type Dept = { id: number; name: string; shortcut: string; divisionId: number };
type Division = { id: number; name: string; shortcut: string };

type TGroup = { id: number; value: number; name: string };

const PERMS: [keyof Omit<FolderGrant, 'folderId'>, string][] = [
  ['canView', t('عرض', 'View')], ['canAdd', t('إضافة', 'Add')], ['canEdit', t('تعديل', 'Edit')], ['canDelete', t('حذف', 'Delete')],
];

// One place for the main admin: accounts, code generation (departments) and archive folder access.
const Users = () => {
  const [users, setUsers] = useState<ArchiveUser[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [departments, setDepartments] = useState<Dept[]>([]);
  const [divisions, setDivisions] = useState<Division[]>([]);
  const [tGroups, setTGroups] = useState<TGroup[]>([]);
  const [microsoft, setMicrosoft] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<ArchiveUser | 'new' | null>(null);
  const [inviteResult, setInviteResult] = useState<InviteResult | null>(null);
  const me = JSON.parse(localStorage.getItem('user') || '{}');

  const load = async () => {
    try {
      const [u, f] = await Promise.all([axios.get(`${API}/users`, auth()), axios.get(`${API}/folders`, auth())]);
      setUsers(u.data);
      setFolders(f.data);
    } catch (err) {
      setError(await errorText(err, t('تعذر تحميل المستخدمين', 'Could not load users')));
    }
  };
  useEffect(() => {
    load();
    fetchAuthOptions().then(o => setMicrosoft(o.microsoft));
    Promise.all([axios.get('/api/departments', auth()), axios.get('/api/divisions', auth())])
      .then(([d, v]) => { setDepartments(d.data); setDivisions(v.data); })
      .catch(() => {});
    axios.get('/api/tgroups', auth()).then(r => setTGroups(r.data)).catch(() => {});
  }, []);

  const folderName = useMemo(() => new Map(folders.map(f => [f.id, f.name])), [folders]);

  const shown = users.filter(u => {
    const q = query.trim().toLowerCase();
    return !q || (u.name || '').toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
  });

  const act = async (fn: () => Promise<unknown>, fallback: string) => {
    setError('');
    try { await fn(); load(); } catch (err) { setError(await errorText(err, fallback)); }
  };
  const toggleActive = (u: ArchiveUser) => {
    if (!window.confirm(u.isActive
      ? t(`إيقاف المستخدم ${u.name || u.email}؟ لن يتمكن من الدخول.`, `Disable ${u.name || u.email}? They will not be able to sign in.`)
      : t(`تفعيل المستخدم ${u.name || u.email}؟`, `Enable ${u.name || u.email}?`))) return;
    act(() => axios.put(`${API}/users/${u.id}`, { isActive: !u.isActive }, auth()), t('تعذر تحديث المستخدم', 'Could not update the user'));
  };
  const resetMfa = (u: ArchiveUser) => {
    if (!window.confirm(t(`إعادة ضبط التحقق بخطوتين للمستخدم ${u.name || u.email}؟\nسيطلب منه مسح رمز QR جديد في الدخول القادم.`, `Reset two-step sign-in for ${u.name || u.email}?\nThey will scan a new QR code at their next sign-in.`))) return;
    act(() => axios.post(`${API}/users/${u.id}/reset-mfa`, {}, auth()), t('تعذر إعادة ضبط التحقق بخطوتين', 'Could not reset two-step sign-in'));
  };
  const remove = (u: ArchiveUser) => {
    if (!window.confirm(t(`حذف المستخدم ${u.name || u.email} نهائيا؟`, `Delete ${u.name || u.email} permanently?`))) return;
    act(() => axios.delete(`/api/users/${u.id}`, auth()), t('تعذر حذف المستخدم', 'Could not delete the user'));
  };
  const sendInvite = async (u: ArchiveUser) => {
    try {
      const res = await axios.post(`${API}/users/${u.id}/invite`, {}, auth());
      setInviteResult({ ...res.data, email: u.email });
    } catch (err) {
      setError(await errorText(err, t('تعذر إرسال الدعوة', 'Could not send the invitation')));
    }
  };

  // ----- small pieces shared by the table and the phone cards -----
  const roleChip = (u: ArchiveUser) => (
    <span className="inline-flex flex-wrap gap-1">
      <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold whitespace-nowrap ${u.role === 'ADMIN' ? 'bg-ink text-iph-gold-light' : 'bg-slate-100 text-slate-600'}`}>{u.role === 'ADMIN' ? t('مدير النظام', 'Main admin') : t('مستخدم', 'User')}</span>
      {u.documentControl && u.role !== 'ADMIN' && <span className="px-2.5 py-0.5 rounded-full text-xs font-bold whitespace-nowrap bg-sky-50 text-sky-800 ring-1 ring-inset ring-sky-200">{t('مراقبة الوثائق', 'Document Control')}</span>}
    </span>
  );
  const codeAccess = (u: ArchiveUser) => {
    const d = u.departments || [];
    if (!d.length) return <span className="text-xs text-text-muted">{u.role === 'ADMIN' ? t('لا توجد إدارة', 'No department') : t('أرشيف فقط', 'Archive only')}</span>;
    const pt = [...(u.publishTGroups || [])].sort((a, b) => a.value - b.value);
    return (
      <span className="flex flex-col gap-1">
        <span className="flex flex-wrap gap-1" title={d.map(x => x.name).join('، ')}>
          {d.slice(0, 3).map(x => <span key={x.id} className="chip chip-gold">{x.shortcut}</span>)}
          {d.length > 3 && <span className="chip">+{d.length - 3}</span>}
        </span>
        <span className="text-xs text-text-muted">
          {u.role === 'ADMIN'
            ? t('يعتمد كل المستويات', 'Approves every T')
            : pt.length ? t(`السري مباشرة: ${pt.map(x => 'T' + x.value).join('، ')}`, `Confidential direct: ${pt.map(x => 'T' + x.value).join(', ')}`) : t('كل المستويات عبر الاعتماد', 'Every T through approval')}
        </span>
      </span>
    );
  };
  const folderAccess = (u: ArchiveUser) => {
    if (u.role === 'ADMIN') return <span className="text-xs text-text-muted">{t('كل المجلدات', 'All folders')}</span>;
    const owned = u.ownedFolders || [];
    const grants = u.folderPermissions || [];
    if (!owned.length && !grants.length) return <span className="text-xs text-text-muted">{t('لا يوجد', 'None')}</span>;
    return (
      <span className="block text-xs leading-relaxed">
        {owned.length > 0 && <span className="block"><span className="font-semibold text-ink">{t('مالك: ', 'Owner: ')}</span>{owned.map(f => f.name).join('، ')}</span>}
        {grants.length > 0 && <span className="block text-text-muted">{t('صلاحية على: ', 'Access to: ')}{grants.map(g => folderName.get(g.folderId) || '?').join('، ')}</span>}
      </span>
    );
  };
  const signIn = (u: ArchiveUser) => (
    microsoft && u.role !== 'ADMIN' ? (
      u.microsoftId
        ? <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700"><ShieldCheck className="w-4 h-4" aria-hidden="true" /> Microsoft</span>
        : <span className="text-xs text-text-muted">{t('Microsoft (لم يدخل بعد)', 'Microsoft (not signed in yet)')}</span>
    ) : u.totpEnabled
      ? <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700"><ShieldCheck className="w-4 h-4" aria-hidden="true" /> {t('مفعل', 'On')}</span>
      : <span className="inline-flex items-center gap-1 text-xs text-text-muted"><ShieldOff className="w-4 h-4" aria-hidden="true" /> {t('غير مفعل', 'Off')}</span>
  );
  const status = (u: ArchiveUser) => (
    <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold whitespace-nowrap ${u.isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-500'}`}>{u.isActive ? t('فعال', 'Active') : t('موقوف', 'Disabled')}</span>
  );
  const rowBtn = 'text-xs font-semibold px-2.5 min-h-10 md:min-h-8 rounded-lg border border-rule-strong bg-sheet hover:bg-iph-gold-cream inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap';
  const actions = (u: ArchiveUser) => (
    <>
      <button className="icon-btn" title={t('تعديل', 'Edit')} aria-label={t('تعديل', 'Edit')} onClick={() => setEditing(u)}><Pencil className="w-4 h-4" /></button>
      {u.id !== me.id && <button className={rowBtn} onClick={() => toggleActive(u)}>{u.isActive ? t('إيقاف', 'Disable') : t('تفعيل', 'Enable')}</button>}
      {microsoft && u.role !== 'ADMIN' && u.isActive && !u.microsoftId && (
        <button className={rowBtn} onClick={() => sendInvite(u)} title={t('إرسال رابط الدخول إلى بريده', 'Email them the sign-in link')}><Mail className="w-3.5 h-3.5" aria-hidden="true" /> {t('دعوة', 'Invite')}</button>
      )}
      {u.totpEnabled && (!microsoft || u.role === 'ADMIN') && (
        <button className={rowBtn} onClick={() => resetMfa(u)} title={t('للمستخدم الذي فقد هاتفه', 'For a user who lost their phone')}>{t('إعادة ضبط التحقق', 'Reset authenticator')}</button>
      )}
      {u.id !== me.id && <button className="icon-btn icon-btn-danger" title={t('حذف', 'Delete')} aria-label={t('حذف', 'Delete')} onClick={() => remove(u)}><Trash2 className="w-4 h-4" /></button>}
    </>
  );

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1 className="page-title">{t('إدارة المستخدمين', 'User management')}</h1>
          <p className="page-lead">{t('كل الحسابات في مكان واحد: حدد لكل مستخدم الإدارات التي ينشئ لها الرموز، والمجلدات التي يصل إليها في الأرشيف.',
            'Every account in one place: choose the departments each user generates codes for, and the archive folders they can reach.')}</p>
        </div>
        <button className="btn btn-primary max-sm:w-full" onClick={() => setEditing('new')}><UserPlus className="w-4 h-4" aria-hidden="true" /> {t('مستخدم جديد', 'New user')}</button>
      </header>

      {error && <div className="mb-4 p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-sm" role="alert">{error}</div>}

      <div className="sheet p-3 sm:p-4 mb-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[14rem]">
          <Search className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted pointer-events-none" aria-hidden="true" />
          <input className="field !ps-9" placeholder={t('ابحث بالاسم أو البريد...', 'Search by name or email...')} aria-label={t('بحث', 'Search')} value={query} onChange={e => setQuery(e.target.value)} />
        </div>
        <span className="text-sm text-text-muted tabular-nums">{shown.length} {t('من', 'of')} {users.length}</span>
      </div>

      {/* Phones */}
      <ul className="md:hidden sheet divide-y divide-rule overflow-hidden">
        {shown.map(u => (
          <li key={u.id} className={`p-4 space-y-3 ${u.isActive ? '' : 'opacity-60'}`}>
            <div className="flex items-start gap-3">
              <div className="flex-1 min-w-0">
                <p className="font-bold truncate">{u.name || '—'}</p>
                <p className="text-sm text-text-muted truncate" dir="ltr" style={{ textAlign: isAr ? 'right' : 'left' }}>{u.email}</p>
              </div>
              <div className="flex flex-col items-end gap-1.5 shrink-0">{roleChip(u)}{status(u)}</div>
            </div>
            <div className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 items-start text-sm">
              <KeyRound className="w-4 h-4 text-seal-text mt-0.5" aria-label={t('إنشاء الرموز', 'Code generation')} />{codeAccess(u)}
              <FolderOpen className="w-4 h-4 text-seal-text mt-0.5" aria-label={t('مجلدات الأرشيف', 'Archive folders')} />{folderAccess(u)}
            </div>
            <div className="flex flex-wrap items-center gap-2">{actions(u)}</div>
          </li>
        ))}
      </ul>

      {/* Tablet and up */}
      <div className="hidden md:block sheet overflow-x-auto">
        <table className="ledger min-w-[980px]">
          <thead>
            <tr>
              <th>{t('المستخدم', 'User')}</th>
              <th>{t('الدور', 'Role')}</th>
              <th>{t('إنشاء الرموز', 'Code generation')}</th>
              <th>{t('مجلدات الأرشيف', 'Archive folders')}</th>
              <th>{microsoft ? t('طريقة الدخول', 'Sign-in') : t('التحقق بخطوتين', 'Two-step')}</th>
              <th>{t('الحالة', 'Status')}</th>
              <th className="!text-end">{t('الإجراءات', 'Actions')}</th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 ? (
              <tr><td colSpan={7} className="p-10 text-center text-text-muted">{t('لا يوجد مستخدمون', 'No users')}</td></tr>
            ) : shown.map(u => (
              <tr key={u.id} className={u.isActive ? '' : 'opacity-60'}>
                <td>
                  <div className="font-semibold">{u.name || '—'}</div>
                  <div className="text-xs text-text-muted" dir="ltr" style={{ textAlign: isAr ? 'right' : 'left' }}>{u.email}</div>
                  <div className="text-[11px] text-text-muted mt-0.5 tabular-nums">{formatDate(u.createdAt)}</div>
                </td>
                <td>{roleChip(u)}</td>
                <td className="max-w-[12rem]">{codeAccess(u)}</td>
                <td className="max-w-[16rem]">{folderAccess(u)}</td>
                <td>{signIn(u)}</td>
                <td>{status(u)}</td>
                <td><div className="flex items-center justify-end gap-1.5">{actions(u)}</div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editing && (
        <UserForm
          user={editing === 'new' ? null : editing}
          microsoft={microsoft}
          isSelf={editing !== 'new' && editing.id === me.id}
          folders={folders}
          departments={departments}
          divisions={divisions}
          tGroups={tGroups}
          onClose={() => setEditing(null)}
          onSaved={invite => { setEditing(null); load(); if (invite) setInviteResult(invite); }}
        />
      )}
      {inviteResult && <InviteDialog result={inviteResult} onClose={() => setInviteResult(null)} />}
    </div>
  );
};

type FormProps = {
  user: ArchiveUser | null;
  microsoft: boolean;
  isSelf: boolean;
  folders: Folder[];
  departments: Dept[];
  divisions: Division[];
  tGroups: TGroup[];
  onClose: () => void;
  onSaved: (invite?: InviteResult) => void;
};

const UserForm = ({ user, microsoft, isSelf, folders, departments, divisions, tGroups, onClose, onSaved }: FormProps) => {
  const [form, setForm] = useState({ name: user?.name || '', email: user?.email || '', password: '', role: user?.role || 'USER' });
  const [deptIds, setDeptIds] = useState<number[]>(user?.departments?.map(d => d.id) || []);
  const [publishT, setPublishT] = useState<number[]>(user?.publishTGroups?.map(g => g.id) || []);
  const [documentControl, setDocumentControl] = useState(!!user?.documentControl);
  const [grants, setGrants] = useState<Record<number, FolderGrant>>(
    Object.fromEntries((user?.folderPermissions || []).map(g => [g.folderId, g])),
  );
  const [deptQuery, setDeptQuery] = useState('');
  const [deptDivision, setDeptDivision] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const isAdminRole = form.role === 'ADMIN';
  const usesMicrosoft = microsoft && !isAdminRole;
  const owned = new Set((user?.ownedFolders || []).map(f => f.id));

  // Folders in tree order with their depth, so subfolders sit under their parent.
  const tree = useMemo(() => {
    const out: { f: Folder; depth: number }[] = [];
    const walk = (parentId: number | null, depth: number) => {
      folders.filter(f => f.parentId === parentId).forEach(f => { out.push({ f, depth }); walk(f.id, depth + 1); });
    };
    walk(null, 0);
    return out;
  }, [folders]);

  const toggleGrant = (folderId: number, key: keyof Omit<FolderGrant, 'folderId'>) => {
    const row = { ...(grants[folderId] || { folderId, canView: false, canAdd: false, canEdit: false, canDelete: false }) };
    row[key] = !row[key];
    if (key !== 'canView' && row[key]) row.canView = true;
    if (key === 'canView' && !row.canView) Object.assign(row, { canAdd: false, canEdit: false, canDelete: false });
    setGrants({ ...grants, [folderId]: row });
  };

  const shownDepts = departments
    .filter(d => !deptDivision || String(d.divisionId) === deptDivision)
    .filter(d => `${d.name} ${d.shortcut}`.toLowerCase().includes(deptQuery.trim().toLowerCase()));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    const body = {
      name: form.name,
      email: form.email,
      password: usesMicrosoft ? undefined : form.password || undefined,
      role: form.role,
      departmentIds: deptIds,
      publishTGroupIds: publishT,
      documentControl: isAdminRole ? false : documentControl,
      grants: isAdminRole ? [] : Object.values(grants).filter(g => g.canView),
    };
    try {
      if (user) {
        await axios.put(`${API}/users/${user.id}`, body, auth());
        return onSaved();
      }
      const res = await axios.post(`${API}/users`, body, auth());
      onSaved(res.data.invite ? { invite: res.data.invite, inviteText: res.data.inviteText, email: res.data.email } : undefined);
    } catch (err) {
      setError(await errorText(err, t('تعذر حفظ المستخدم', 'Could not save the user')));
    } finally {
      setSaving(false);
    }
  };

  const section = 'rounded-2xl border border-rule bg-paper/60 p-4 sm:p-5';

  return (
    <Modal title={user ? t(`تعديل: ${user.name || user.email}`, `Edit: ${user.name || user.email}`) : t('مستخدم جديد', 'New user')} onClose={onClose} wide>
      <form onSubmit={submit} className="space-y-5">
        {/* 1. Account */}
        <fieldset className={section}>
          <legend className="section-title px-1">{t('الحساب', 'Account')}</legend>
          <div className="grid sm:grid-cols-2 gap-4 mt-2">
            {!user && usesMicrosoft && (
              <div className="sm:col-span-2"><DirectorySearch onPick={p => setForm(f => ({ ...f, name: p.name || f.name, email: p.email }))} /></div>
            )}
            <div>
              <label className="label" htmlFor="u-name">{t('الاسم الكامل', 'Full name')}</label>
              <input id="u-name" className="field" required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
            </div>
            <div>
              <label className="label" htmlFor="u-email">{usesMicrosoft ? t('بريد حساب Microsoft في الشركة', 'Company Microsoft email') : t('البريد الإلكتروني', 'Email')}</label>
              <input id="u-email" type="email" dir="ltr" className="field" required value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
            </div>
            <div>
              <label className="label" htmlFor="u-role">{t('الدور', 'Role')}</label>
              <select id="u-role" className="field" value={form.role} disabled={isSelf} onChange={e => setForm({ ...form, role: e.target.value })}>
                <option value="USER">{t('مستخدم', 'User')}</option>
                <option value="ADMIN">{t('مدير النظام', 'Main admin')}</option>
              </select>
            </div>
            {usesMicrosoft ? (
              <p className="self-end text-xs text-text-muted bg-iph-gold-cream rounded-lg p-2.5">
                {t('يدخل بزر «الدخول بحساب Microsoft» بنفس البريد، بدون كلمة مرور.', 'Signs in with “Sign in with Microsoft” using this email, no password.')}
                {!user && t(' تصله دعوة بعد الحفظ.', ' An invitation is sent after saving.')}
              </p>
            ) : (
              <div>
                <label className="label" htmlFor="u-pass">{user ? t('كلمة مرور جديدة (اختياري)', 'New password (optional)') : t('كلمة المرور', 'Password')}</label>
                <input id="u-pass" type="password" dir="ltr" autoComplete="new-password" minLength={6} className="field" required={!user}
                  value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} />
              </div>
            )}
          </div>
          {isAdminRole && (
            <p className="mt-4 text-sm text-text-muted">{t('مدير النظام يرى كل المجلدات ويدير الإعدادات، ويحتاج تطبيق المصادقة عند الدخول. لإنشاء الرموز يحتاج إدارة واحدة على الأقل أدناه.',
              'The main admin sees every folder, manages settings and needs the authenticator app to sign in. To generate codes they need at least one department below.')}</p>
          )}
        </fieldset>

        {/* 2. Code generation */}
            <fieldset className={section}>
              <legend className="section-title px-1 flex items-center gap-2"><KeyRound className="w-4 h-4 text-seal-text" aria-hidden="true" />{t('إنشاء الرموز', 'Code generation')}</legend>
              <p className="text-sm text-text-muted mt-1 mb-3">
                {deptIds.length
                  ? t(`ينشئ الرموز لـ ${deptIds.length} إدارة.`, `Generates codes for ${deptIds.length} department(s).`)
                  : isAdminRole
                    ? t('بدون إدارة لا ينشئ رموزا.', 'With no department, no codes can be generated.')
                    : t('بدون إدارة = أرشيف فقط، لا ينشئ رموزا.', 'No department = archive only, no code generation.')}
              </p>
              <div className="flex flex-wrap gap-2 mb-3">
                <select className="field field-sm sm:w-56" aria-label={t('الإضافة', 'Additional')} value={deptDivision} onChange={e => setDeptDivision(e.target.value)}>
                  <option value="">{t('جميع الإضافات', 'All additionals')}</option>
                  {divisions.map(d => <option key={d.id} value={d.id}>{d.name} ({d.shortcut})</option>)}
                </select>
                <input className="field field-sm flex-1 min-w-[10rem]" placeholder={t('ابحث في الإدارات...', 'Search departments...')} aria-label={t('بحث في الإدارات', 'Search departments')}
                  value={deptQuery} onChange={e => setDeptQuery(e.target.value)} />
                {deptIds.length > 0 && <button type="button" className="btn btn-quiet !min-h-9 text-sm" onClick={() => setDeptIds([])}>{t('إلغاء الكل', 'Clear all')}</button>}
              </div>
              <div className="grid sm:grid-cols-2 gap-1.5 max-h-52 overflow-y-auto pe-1">
                {shownDepts.map(d => (
                  <label key={d.id} className="flex items-center gap-2 min-h-10 px-2.5 rounded-lg border border-rule bg-sheet text-sm cursor-pointer has-[:checked]:border-seal has-[:checked]:bg-iph-gold-cream transition-colors">
                    <input type="checkbox" className="w-4 h-4 accent-iph-burgundy shrink-0" checked={deptIds.includes(d.id)}
                      onChange={e => setDeptIds(e.target.checked ? [...deptIds, d.id] : deptIds.filter(x => x !== d.id))} />
                    <span className="truncate flex-1">{d.name}</span>
                    <span className="code-mono text-xs text-text-muted">{d.shortcut}</span>
                  </label>
                ))}
                {shownDepts.length === 0 && <p className="text-sm text-text-muted p-2">{t('لا توجد نتائج', 'No results')}</p>}
              </div>

              {/* Which T levels this person publishes directly; the rest are sent for approval. */}
              <div className="mt-4 pt-4 border-t border-dashed border-rule">
                <p className="text-sm font-semibold text-ink">{t('المستندات السرية حسب المستوى T', 'Confidential documents by T level')}</p>
                <p className="text-xs text-text-muted mt-0.5 mb-2.5">{isAdminRole
                  ? t('مدير النظام هو معتمِد كل المستويات حاليا.', 'The main admin is the approver for every T level for now.')
                  : t('كل مستند غير سري يمر بمراقبة الوثائق ومعتمِد T. المستند السري من المستويات المحددة يُؤرشف مباشرة دون معتمِد؛ وغيرها يذهب لمعتمِد T.', 'Every non-confidential document goes through Document Control and the T approver. A confidential document of a ticked level is archived straight away; other levels go to the T approver.')}</p>
                {!isAdminRole && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {tGroups.map(g => (
                      <label key={g.id} className="flex items-center gap-2 min-h-10 px-2.5 rounded-lg border border-rule bg-sheet text-sm cursor-pointer has-[:checked]:border-seal has-[:checked]:bg-iph-gold-cream transition-colors">
                        <input type="checkbox" className="w-4 h-4 accent-iph-burgundy shrink-0" checked={publishT.includes(g.id)}
                          onChange={e => setPublishT(e.target.checked ? [...publishT, g.id] : publishT.filter(x => x !== g.id))} />
                        <span className="code-mono text-xs font-bold text-seal-text">T{g.value}</span>
                        <span className="truncate">{g.name}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            </fieldset>

        {!isAdminRole && (
            <label className="flex items-start gap-3 rounded-xl border border-rule bg-sheet px-4 py-3 cursor-pointer has-[:checked]:border-sky-300 has-[:checked]:bg-sky-50/60">
              <input type="checkbox" className="mt-1 w-4 h-4 accent-iph-burgundy shrink-0" checked={documentControl} onChange={e => setDocumentControl(e.target.checked)} />
              <span>
                <span className="flex items-center gap-1.5 font-semibold text-ink"><FileCheck2 className="w-4 h-4 text-seal-text" aria-hidden="true" />{t('مراقبة الوثائق (Document Control)', 'Document Control')}</span>
                <span className="block text-xs text-text-muted mt-0.5 leading-relaxed">{t('يراجع مستند كل رمز جديد غير سري وينظمه ويعيد رفعه، ويعطي الاعتماد النهائي، ويرى كل سجلات الأرشيف غير السرية.',
                  'Reviews, organises and re-uploads the document of every new non-confidential code, gives the final approval, and sees every archive record that is not confidential.')}</span>
              </span>
            </label>
        )}
        {!isAdminRole && (
            /* 3. Archive folders (the main admin sees every folder) */
            <fieldset className={section}>
              <legend className="section-title px-1 flex items-center gap-2"><FolderOpen className="w-4 h-4 text-seal-text" aria-hidden="true" />{t('مجلدات الأرشيف', 'Archive folders')}</legend>
              <p className="text-sm text-text-muted mt-1 mb-3">{t('الصلاحية على مجلد تشمل مجلداته الفرعية.', 'Access to a folder also covers its subfolders.')}</p>
              {tree.length === 0 ? (
                <p className="text-sm text-text-muted">{t('لا توجد مجلدات بعد.', 'No folders yet.')}</p>
              ) : (
                <div className="border border-rule rounded-xl overflow-hidden bg-sheet max-h-72 overflow-y-auto">
                  <table className="ledger !text-sm">
                    <thead className="sticky top-0 z-10">
                      <tr><th>{t('المجلد', 'Folder')}</th>{PERMS.map(([k, l]) => <th key={k} className="!text-center w-16">{l}</th>)}</tr>
                    </thead>
                    <tbody>
                      {tree.map(({ f, depth }) => (
                        <tr key={f.id}>
                          <td style={{ paddingInlineStart: `${0.85 + depth * 1.25}rem` }}>
                            <span className="font-medium">{f.name}</span>
                            {f.owner && <span className="block text-[11px] text-text-muted">{t('المالك: ', 'Owner: ')}{f.owner.name || f.owner.email}</span>}
                          </td>
                          {owned.has(f.id) ? (
                            <td colSpan={4} className="!text-center"><span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-iph-gold-cream text-seal-text">{t('مالك المجلد', 'Folder owner')}</span></td>
                          ) : PERMS.map(([k, l]) => (
                            <td key={k} className="!text-center">
                              <input type="checkbox" className="w-4 h-4 accent-iph-burgundy" checked={!!grants[f.id]?.[k]} onChange={() => toggleGrant(f.id, k)}
                                aria-label={`${l} — ${f.name}`} />
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </fieldset>
        )}

        {error && <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-sm" role="alert">{error}</div>}
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <button type="button" className="btn btn-quiet" onClick={onClose}>{t('إلغاء', 'Cancel')}</button>
          <button type="submit" className="btn btn-primary sm:min-w-36" disabled={saving}>{saving ? t('جار الحفظ...', 'Saving...') : t('حفظ', 'Save')}</button>
        </div>
      </form>
    </Modal>
  );
};

export default Users;
