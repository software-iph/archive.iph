import { useEffect, useState } from 'react';
import axios from 'axios';
import { Copy, Mail, Pencil, Search, ShieldCheck, ShieldOff, UserPlus } from 'lucide-react';
import Modal from './Modal';
import { t, isAr } from '../../i18n';
import {
  API, auth, errorText, fetchAuthOptions, formatDate, inputClass, labelClass, primaryBtn, secondaryBtn,
  type ArchiveUser, type InviteResult,
} from './archiveApi';

// Folder owners create and manage the users of their archive.
const ArchiveUsers = () => {
  const [users, setUsers] = useState<ArchiveUser[]>([]);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<ArchiveUser | 'new' | null>(null);
  const me = JSON.parse(localStorage.getItem('user') || '{}');
  const isAdmin = me?.role === 'ADMIN';
  // Microsoft sign-in on: users (not main admins) sign in with their company account, no password here.
  const [microsoft, setMicrosoft] = useState(false);
  useEffect(() => { fetchAuthOptions().then(o => setMicrosoft(o.microsoft)); }, []);
  const [inviteResult, setInviteResult] = useState<InviteResult | null>(null);

  const sendInvite = async (u: ArchiveUser) => {
    try {
      const res = await axios.post(`${API}/users/${u.id}/invite`, {}, auth());
      setInviteResult({ ...res.data, email: u.email });
    } catch (err) {
      setError(await errorText(err, t('تعذر إرسال الدعوة', 'Could not send the invitation')));
    }
  };

  const load = async () => {
    try {
      const res = await axios.get(`${API}/users`, auth());
      setUsers(res.data);
    } catch (err) {
      setError(await errorText(err, t('تعذر تحميل المستخدمين', 'Could not load users')));
    }
  };
  useEffect(() => { load(); }, []);

  const toggleActive = async (u: ArchiveUser) => {
    if (!window.confirm(u.isActive
      ? t(`إيقاف المستخدم ${u.name || u.email}؟ لن يتمكن من الدخول.`, `Disable ${u.name || u.email}? They will not be able to sign in.`)
      : t(`تفعيل المستخدم ${u.name || u.email}؟`, `Enable ${u.name || u.email}?`))) return;
    try {
      await axios.put(`${API}/users/${u.id}`, { isActive: !u.isActive }, auth());
      load();
    } catch (err) {
      setError(await errorText(err, t('تعذر تحديث المستخدم', 'Could not update the user')));
    }
  };

  const resetMfa = async (u: ArchiveUser) => {
    if (!window.confirm(t(`إعادة ضبط التحقق بخطوتين للمستخدم ${u.name || u.email}؟\nسيطلب منه مسح رمز QR جديد في الدخول القادم.`, `Reset two-step sign-in for ${u.name || u.email}?\nThey will scan a new QR code at their next sign-in.`))) return;
    try {
      await axios.post(`${API}/users/${u.id}/reset-mfa`, {}, auth());
      load();
    } catch (err) {
      setError(await errorText(err, t('تعذر إعادة ضبط التحقق بخطوتين', 'Could not reset two-step sign-in')));
    }
  };

  // Shared by the table (tablet and up) and the cards (phones).
  const roleBadge = (u: ArchiveUser) => (
    <span className={`px-2 py-0.5 rounded-full text-xs font-bold whitespace-nowrap ${u.role === 'ADMIN' ? 'bg-ink text-iph-gold-light' : 'bg-slate-100 text-slate-600'}`}>
      {u.role === 'ADMIN' ? t('مدير النظام', 'Main admin') : t('مستخدم', 'User')}
    </span>
  );
  const statusBadge = (u: ArchiveUser) => (
    <span className={`px-2 py-0.5 rounded-full text-xs font-bold whitespace-nowrap ${u.isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-500'}`}>
      {u.isActive ? t('فعال', 'Active') : t('موقوف', 'Disabled')}
    </span>
  );
  const methodBadge = (u: ArchiveUser) => (
    microsoft && u.role !== 'ADMIN' ? (
      u.microsoftId ? (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700"><ShieldCheck className="w-4 h-4" aria-hidden="true" /> Microsoft</span>
      ) : (
        <span className="inline-flex items-center gap-1 text-xs text-text-muted" title={t('يرتبط الحساب عند أول دخول بحساب Microsoft', 'The account is linked at the first Microsoft sign-in')}>{t('Microsoft (لم يدخل بعد)', 'Microsoft (not signed in yet)')}</span>
      )
    ) : u.totpEnabled ? (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700"><ShieldCheck className="w-4 h-4" aria-hidden="true" /> {t('مفعل', 'On')}</span>
    ) : (
      <span className="inline-flex items-center gap-1 text-xs text-text-muted"><ShieldOff className="w-4 h-4" aria-hidden="true" /> {t('غير مفعل', 'Off')}</span>
    )
  );
  const rowBtn = 'text-xs font-semibold px-2.5 min-h-10 md:min-h-8 rounded-lg border border-rule-strong bg-sheet hover:bg-iph-gold-cream inline-flex items-center justify-center gap-1 transition-colors';
  const actions = (u: ArchiveUser) => (
    <>
      <button className="w-10 h-10 md:w-8 md:h-8 inline-flex items-center justify-center rounded-lg hover:bg-iph-gold-cream text-slate-600 transition-colors" title={t('تعديل', 'Edit')} aria-label={t('تعديل', 'Edit')} onClick={() => setEditing(u)}><Pencil className="w-4 h-4" /></button>
      <button className={rowBtn} onClick={() => toggleActive(u)}>
        {u.isActive ? t('إيقاف', 'Disable') : t('تفعيل', 'Enable')}
      </button>
      {microsoft && u.role !== 'ADMIN' && u.isActive && !u.microsoftId && (
        <button className={rowBtn} onClick={() => sendInvite(u)} title={t('إرسال رابط الدخول إلى بريده', 'Email them the sign-in link')}>
          <Mail className="w-3.5 h-3.5" aria-hidden="true" /> {t('دعوة', 'Invite')}
        </button>
      )}
      {isAdmin && u.totpEnabled && (!microsoft || u.role === 'ADMIN') && (
        <button className={rowBtn} onClick={() => resetMfa(u)} title={t('للمستخدم الذي فقد هاتفه', 'For a user who lost their phone')}>
          {t('إعادة ضبط التحقق', 'Reset authenticator')}
        </button>
      )}
    </>
  );

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">{t('مستخدمو مجلداتي', 'My folder users')}</h1>
          <p className="page-lead">{t('المستخدمون الذين أنشأتهم لمجلداتك. هم للأرشيف فقط ويرون المجلدات التي تمنحهم صلاحية عليها.',
            'Users you created for your folders. They are archive only and see the folders you give them access to.')}</p>
        </div>
      </div>
      <div className="mb-4 flex items-start gap-3 rounded-xl bg-iph-gold-cream border border-rule px-4 py-3 text-sm">
        <UserPlus className="w-5 h-5 text-seal-text shrink-0" aria-hidden="true" />
        <span>{t('لإضافة مستخدم: افتح الأرشيف، اختر المجلد، ثم «إعدادات المجلد» ← «إنشاء مستخدم لهذا المجلد».',
          'To add a user: open the archive, pick the folder, then “Folder settings” → “Create a user for this folder”.')}</span>
      </div>

      {error && <div className="mb-4 p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-sm">{error}</div>}

      {/* Phones: one card per person */}
      <ul className="md:hidden sheet divide-y divide-rule overflow-hidden" aria-label={t('المستخدمون', 'Users')}>
        {users.length === 0 ? (
          <li className="p-10 text-center text-text-muted">{t('لا يوجد مستخدمون بعد', 'No users yet')}</li>
        ) : users.map(u => (
          <li key={u.id} className={`p-4 ${u.isActive ? '' : 'bg-slate-50 text-slate-400'}`}>
            <div className="flex items-start gap-3">
              <div className="flex-1 min-w-0">
                <p className="font-bold text-text truncate">{u.name || '—'}</p>
                <p className="text-sm text-text-muted truncate" dir="ltr" style={{ textAlign: isAr ? 'right' : 'left' }}>{u.email}</p>
              </div>
              <div className="flex flex-col items-end gap-1.5 shrink-0">{roleBadge(u)}{statusBadge(u)}</div>
            </div>
            <div className="flex items-center justify-between gap-3 mt-2 text-xs text-text-muted">
              {methodBadge(u)}
              <span className="tabular-nums">{formatDate(u.createdAt)}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2 mt-3">{actions(u)}</div>
          </li>
        ))}
      </ul>

      <div className="hidden md:block sheet overflow-x-auto">
        <table className="ledger">
          <thead>
            <tr>
              <th className="p-3 text-start">{t('الاسم', 'Name')}</th>
              <th className="p-3 text-start">{t('البريد الإلكتروني', 'Email')}</th>
              <th className="p-3 text-start">{t('الدور', 'Role')}</th>
              <th className="p-3 text-start">{t('الحالة', 'Status')}</th>
              <th className="p-3 text-start">{microsoft ? t('طريقة الدخول', 'Sign-in method') : t('التحقق بخطوتين', 'Two-step sign-in')}</th>
              <th className="p-3 text-start">{t('تاريخ الإنشاء', 'Created')}</th>
              <th className="p-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {users.length === 0 ? (
              <tr><td colSpan={7} className="p-10 text-center text-slate-400">{t('لا يوجد مستخدمون بعد', 'No users yet')}</td></tr>
            ) : users.map(u => (
              <tr key={u.id} className={u.isActive ? '' : 'bg-slate-50 text-slate-400'}>
                <td className="p-3 font-medium whitespace-nowrap">{u.name || "—"}</td>
                <td className="p-3" dir="ltr" style={{ textAlign: isAr ? 'right' : 'left' }}>{u.email}</td>
                <td className="p-3">{roleBadge(u)}</td>
                <td className="p-3">{statusBadge(u)}</td>
                <td className="p-3">{methodBadge(u)}</td>
                <td className="p-3 tabular-nums whitespace-nowrap">{formatDate(u.createdAt)}</td>
                <td className="p-3">
                  <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">{actions(u)}</div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editing && <UserForm isAdmin={isAdmin} microsoft={microsoft} user={editing === 'new' ? null : editing} onClose={() => setEditing(null)}
        onSaved={result => { setEditing(null); load(); if (result) setInviteResult(result); }} />}
      {inviteResult && <InviteDialog result={inviteResult} onClose={() => setInviteResult(null)} />}
    </div>
  );
};

type Person = { name: string; email: string; jobTitle: string };

const UserForm = ({ user, isAdmin, microsoft, onClose, onSaved }: { user: ArchiveUser | null; isAdmin: boolean; microsoft: boolean; onClose: () => void; onSaved: (invite?: InviteResult) => void }) => {
  const [form, setForm] = useState({ name: user?.name || '', email: user?.email || '', password: '', role: 'USER' });
  const [error, setError] = useState('');
  // Only main admins have a password once Microsoft sign-in is on.
  const role = user ? user.role : form.role;
  const usesMicrosoft = microsoft && role !== 'ADMIN';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const password = usesMicrosoft ? undefined : form.password || undefined;
      if (user) {
        await axios.put(`${API}/users/${user.id}`, { name: form.name, email: form.email, password }, auth());
        return onSaved();
      }
      const res = await axios.post(`${API}/users`, { ...form, password }, auth());
      onSaved(res.data.invite ? { invite: res.data.invite, inviteText: res.data.inviteText, email: res.data.email } : undefined);
    } catch (err) {
      setError(await errorText(err, t('تعذر حفظ المستخدم', 'Could not save the user')));
    }
  };

  return (
    <Modal title={user ? t('تعديل مستخدم', 'Edit user') : t('مستخدم جديد', 'New user')} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {!user && usesMicrosoft && (
          <DirectorySearch onPick={p => setForm(f => ({ ...f, name: p.name || f.name, email: p.email }))} />
        )}
        <div>
          <label className={labelClass} htmlFor="uname">{t('الاسم الكامل', 'Full name')}</label>
          <input id="uname" className={inputClass} required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
        </div>
        <div>
          <label className={labelClass} htmlFor="uemail">{usesMicrosoft ? t('بريد حساب Microsoft في الشركة', 'Company Microsoft account email') : t('البريد الإلكتروني (لتسجيل الدخول)', 'Email (used to sign in)')}</label>
          <input id="uemail" type="email" dir="ltr" className={inputClass} required value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
        </div>
        {usesMicrosoft ? (
          <p className="text-xs text-slate-500 bg-iph-gold-cream rounded p-2">{t('يدخل هذا المستخدم بزر «الدخول بحساب Microsoft» بنفس البريد. لا يحتاج كلمة مرور.', 'This user signs in with the “Sign in with Microsoft” button using this email. No password is needed.')}{!user && t(' بعد الحفظ تصله دعوة فيها رابط الدخول.', ' After saving, they receive an invitation with the sign-in link.')}</p>
        ) : (
        <div>
          <label className={labelClass} htmlFor="upass">{user ? t('كلمة مرور جديدة (اختياري)', 'New password (optional)') : t('كلمة المرور', 'Password')}</label>
          <input id="upass" type="password" dir="ltr" autoComplete="new-password" minLength={6} className={inputClass} required={!user}
            value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} />
          <p className="text-xs text-slate-400 mt-1">{t('6 أحرف على الأقل', 'At least 6 characters')}</p>
        </div>
        )}
        {!user && isAdmin && (
          <div>
            <label className={labelClass} htmlFor="urole">{t('الدور', 'Role')}</label>
            <select id="urole" className={inputClass} value={form.role} onChange={e => setForm({ ...form, role: e.target.value })}>
              <option value="USER">{t('مستخدم (يمكن أن يكون مالك مجلد)', 'User (can be a folder owner)')}</option>
              <option value="ADMIN">{t('مدير النظام', 'Main admin')}</option>
            </select>
          </div>
        )}
        {!user && <p className="text-xs text-slate-500 bg-iph-gold-cream rounded p-2">{t('بعد الإنشاء، افتح «إعدادات المجلد» لمنح المستخدم صلاحية على المجلدات.', 'After creating the user, open “Folder settings” to give them permissions on folders.')}</p>}
        {error && <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-sm">{error}</div>}
        <div className="flex gap-3 max-sm:[&>button]:flex-1">
          <button type="submit" className={primaryBtn}>{t('حفظ', 'Save')}</button>
          <button type="button" className={secondaryBtn} onClick={onClose}>{t('إلغاء', 'Cancel')}</button>
        </div>
      </form>
    </Modal>
  );
};

// After adding a Microsoft user (or pressing "Invite"): says whether the email went out,
// and always offers the invitation text to copy into Teams, WhatsApp, etc.
export const InviteDialog = ({ result, onClose }: { result: InviteResult; onClose: () => void }) => {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(result.inviteText);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  const status = {
    sent: { cls: 'bg-emerald-50 border-emerald-200 text-emerald-800', text: t(`تم إرسال الدعوة إلى ${result.email || 'بريد المستخدم'}.`, `Invitation sent to ${result.email || 'the user\'s email'}.`) },
    off: { cls: 'bg-iph-gold-cream border-rule text-text', text: t('إرسال البريد غير مفعل. انسخ النص وأرسله للمستخدم.', 'Email sending is off. Copy the text and send it to the user.') },
    failed: { cls: 'bg-rose-50 border-rose-200 text-rose-800', text: t('تعذر إرسال البريد. انسخ النص وأرسله للمستخدم.', 'Could not send the email. Copy the text and send it to the user.') },
  }[result.invite];
  return (
    <Modal title={t('دعوة المستخدم', 'Invite user')} onClose={onClose}>
      <div className="space-y-4">
        <div className={`p-3 border rounded-lg text-sm ${status.cls}`} role="status">{status.text}</div>
        <div>
          <label className={labelClass} htmlFor="invtext">{t('نص الدعوة', 'Invitation text')}</label>
          <textarea id="invtext" readOnly rows={6} className={`${inputClass} text-sm leading-relaxed`} value={result.inviteText} onFocus={e => e.currentTarget.select()} />
        </div>
        <div className="flex gap-3 max-sm:[&>button]:flex-1">
          <button type="button" className={primaryBtn} onClick={copy}><Copy className="w-4 h-4" aria-hidden="true" /> {copied ? t('تم النسخ', 'Copied') : t('نسخ النص', 'Copy text')}</button>
          <button type="button" className={secondaryBtn} onClick={onClose}>{t('إغلاق', 'Close')}</button>
        </div>
      </div>
    </Modal>
  );
};

// Search the company directory (Microsoft 365) and fill in name and email.
// If the server may not search the directory, a note is shown and the email is typed by hand.
export const DirectorySearch = ({ onPick }: { onPick: (p: Person) => void }) => {
  const [q, setQ] = useState('');
  const [people, setPeople] = useState<Person[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setPeople([]); setNote(''); return; }
    let active = true;
    const timer = setTimeout(async () => {
      setBusy(true);
      try {
        const res = await axios.get(`${API}/microsoft/users`, { ...auth(), params: { q: term } });
        if (active) { setPeople(res.data); setNote(res.data.length ? '' : t('لا توجد نتائج', 'No results')); }
      } catch (err) {
        if (active) { setPeople([]); setNote(await errorText(err, t('تعذر البحث في دليل الشركة', 'Could not search the company directory'))); }
      } finally {
        if (active) setBusy(false);
      }
    }, 350);
    return () => { active = false; clearTimeout(timer); };
  }, [q]);

  return (
    <div>
      <label className={labelClass} htmlFor="udir">{t('بحث في حسابات الشركة', 'Search company accounts')}</label>
      <div className="relative">
        <Search className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted pointer-events-none" aria-hidden="true" />
        <input id="udir" className={`${inputClass} ps-9`} placeholder={t('اكتب الاسم أو البريد', 'Type a name or email')} value={q} onChange={e => setQ(e.target.value)} autoComplete="off" />
      </div>
      {busy && <p className="text-xs text-text-muted mt-1">{t('جار البحث...', 'Searching...')}</p>}
      {!busy && note && <p className="text-xs text-text-muted mt-1">{note}</p>}
      {people.length > 0 && (
        <ul className="mt-2 max-h-56 overflow-y-auto rounded-lg border border-rule divide-y divide-slate-100 bg-white">
          {people.map(p => (
            <li key={p.email}>
              <button type="button" className="w-full text-start px-3 py-2 hover:bg-iph-gold-cream"
                onClick={() => { onPick(p); setPeople([]); setQ(''); setNote(''); }}>
                <span className="block text-sm font-medium text-text">{p.name || p.email}</span>
                <span className="block text-xs text-text-muted" dir="ltr" style={{ textAlign: isAr ? 'right' : 'left' }}>{p.email}{p.jobTitle ? ` · ${p.jobTitle}` : ''}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default ArchiveUsers;
