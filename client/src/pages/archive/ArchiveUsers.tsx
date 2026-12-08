import { useEffect, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { ArrowRight, Copy, Mail, Pencil, Search, ShieldCheck, ShieldOff, UserPlus } from 'lucide-react';
import Modal from './Modal';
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
      setError(await errorText(err, 'تعذر إرسال الدعوة'));
    }
  };

  const load = async () => {
    try {
      const res = await axios.get(`${API}/users`, auth());
      setUsers(res.data);
    } catch (err) {
      setError(await errorText(err, 'تعذر تحميل المستخدمين'));
    }
  };
  useEffect(() => { load(); }, []);

  const toggleActive = async (u: ArchiveUser) => {
    if (!window.confirm(u.isActive ? `إيقاف المستخدم ${u.name || u.email}؟ لن يتمكن من الدخول.` : `تفعيل المستخدم ${u.name || u.email}؟`)) return;
    try {
      await axios.put(`${API}/users/${u.id}`, { isActive: !u.isActive }, auth());
      load();
    } catch (err) {
      setError(await errorText(err, 'تعذر تحديث المستخدم'));
    }
  };

  const resetMfa = async (u: ArchiveUser) => {
    if (!window.confirm(`إعادة ضبط التحقق بخطوتين للمستخدم ${u.name || u.email}؟\nسيطلب منه مسح رمز QR جديد في الدخول القادم.`)) return;
    try {
      await axios.post(`${API}/users/${u.id}/reset-mfa`, {}, auth());
      load();
    } catch (err) {
      setError(await errorText(err, 'تعذر إعادة ضبط التحقق بخطوتين'));
    }
  };

  return (
    <div dir="rtl" className="max-w-5xl mx-auto px-4 py-6">
      <Link to="/" className="inline-flex items-center gap-1 text-sm font-medium text-seal-text hover:text-ink hover:underline underline-offset-4 mb-5 min-h-8"><ArrowRight className="w-4 h-4" aria-hidden="true" /> العودة إلى الأرشيف</Link>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="register-title text-3xl">مستخدمو الأرشيف</h1>
          <p className="text-sm text-slate-500">{isAdmin
            ? 'كل مستخدمي الأرشيف. أنشئ حسابا لكل مالك مجلد، ثم أنشئ له مجلدا رئيسيا من صفحة الأرشيف.'
            : 'المستخدمون الذين أنشأتهم. يرون فقط المجلدات التي تمنحهم صلاحية عليها من إعدادات المجلد.'}</p>
        </div>
        <button className={primaryBtn} onClick={() => setEditing('new')}><UserPlus className="w-4 h-4" /> مستخدم جديد</button>
      </div>

      {error && <div className="mb-4 p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-sm">{error}</div>}

      <div className="sheet overflow-x-auto">
        <table className="ledger">
          <thead>
            <tr>
              <th className="p-3 text-right">الاسم</th>
              <th className="p-3 text-right">البريد الإلكتروني</th>
              <th className="p-3 text-right">الدور</th>
              <th className="p-3 text-right">الحالة</th>
              <th className="p-3 text-right">{microsoft ? 'طريقة الدخول' : 'التحقق بخطوتين'}</th>
              <th className="p-3 text-right">تاريخ الإنشاء</th>
              <th className="p-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {users.length === 0 ? (
              <tr><td colSpan={7} className="p-10 text-center text-slate-400">لا يوجد مستخدمون بعد</td></tr>
            ) : users.map(u => (
              <tr key={u.id} className={u.isActive ? '' : 'bg-slate-50 text-slate-400'}>
                <td className="p-3 font-medium">{u.name || '—'}</td>
                <td className="p-3" dir="ltr" style={{ textAlign: 'right' }}>{u.email}</td>
                <td className="p-3">
                  <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${u.role === 'ADMIN' ? 'bg-ink text-iph-gold-light' : 'bg-slate-100 text-slate-600'}`}>
                    {u.role === 'ADMIN' ? 'مدير النظام' : 'مستخدم'}
                  </span>
                </td>
                <td className="p-3">
                  <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${u.isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-500'}`}>
                    {u.isActive ? 'فعال' : 'موقوف'}
                  </span>
                </td>
                <td className="p-3">
                  {microsoft && u.role !== 'ADMIN' ? (
                    u.microsoftId ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700"><ShieldCheck className="w-4 h-4" aria-hidden="true" /> Microsoft</span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs text-text-muted" title="يرتبط الحساب عند أول دخول بحساب Microsoft">Microsoft (لم يدخل بعد)</span>
                    )
                  ) : u.totpEnabled ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700"><ShieldCheck className="w-4 h-4" aria-hidden="true" /> مفعل</span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs text-text-muted"><ShieldOff className="w-4 h-4" aria-hidden="true" /> غير مفعل</span>
                  )}
                </td>
                <td className="p-3">{formatDate(u.createdAt)}</td>
                <td className="p-3 text-left whitespace-nowrap">
                  <button className="p-1.5 rounded hover:bg-slate-100 text-slate-600" title="تعديل" onClick={() => setEditing(u)}><Pencil className="w-4 h-4" /></button>
                  <button className="text-xs font-semibold mr-2 px-2.5 py-1 rounded border border-slate-200 hover:bg-slate-50" onClick={() => toggleActive(u)}>
                    {u.isActive ? 'إيقاف' : 'تفعيل'}
                  </button>
                  {microsoft && u.role !== 'ADMIN' && u.isActive && !u.microsoftId && (
                    <button className="text-xs font-semibold mr-2 px-2.5 py-1 rounded border border-slate-200 hover:bg-slate-50 inline-flex items-center gap-1" onClick={() => sendInvite(u)} title="إرسال رابط الدخول إلى بريده">
                      <Mail className="w-3.5 h-3.5" aria-hidden="true" /> دعوة
                    </button>
                  )}
                  {isAdmin && u.totpEnabled && (!microsoft || u.role === 'ADMIN') && (
                    <button className="text-xs font-semibold mr-2 px-2.5 py-1 rounded border border-slate-200 hover:bg-slate-50" onClick={() => resetMfa(u)} title="للمستخدم الذي فقد هاتفه">
                      إعادة ضبط التحقق
                    </button>
                  )}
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
      setError(await errorText(err, 'تعذر حفظ المستخدم'));
    }
  };

  return (
    <Modal title={user ? 'تعديل مستخدم' : 'مستخدم جديد'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {!user && usesMicrosoft && (
          <DirectorySearch onPick={p => setForm(f => ({ ...f, name: p.name || f.name, email: p.email }))} />
        )}
        <div>
          <label className={labelClass} htmlFor="uname">الاسم الكامل</label>
          <input id="uname" className={inputClass} required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
        </div>
        <div>
          <label className={labelClass} htmlFor="uemail">{usesMicrosoft ? 'بريد حساب Microsoft في الشركة' : 'البريد الإلكتروني (لتسجيل الدخول)'}</label>
          <input id="uemail" type="email" dir="ltr" className={inputClass} required value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
        </div>
        {usesMicrosoft ? (
          <p className="text-xs text-slate-500 bg-iph-gold-cream rounded p-2">يدخل هذا المستخدم بزر «الدخول بحساب Microsoft» بنفس البريد. لا يحتاج كلمة مرور.{!user && ' بعد الحفظ تصله دعوة فيها رابط الدخول.'}</p>
        ) : (
        <div>
          <label className={labelClass} htmlFor="upass">{user ? 'كلمة مرور جديدة (اختياري)' : 'كلمة المرور'}</label>
          <input id="upass" type="password" dir="ltr" autoComplete="new-password" minLength={6} className={inputClass} required={!user}
            value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} />
          <p className="text-xs text-slate-400 mt-1">6 أحرف على الأقل</p>
        </div>
        )}
        {!user && isAdmin && (
          <div>
            <label className={labelClass} htmlFor="urole">الدور</label>
            <select id="urole" className={inputClass} value={form.role} onChange={e => setForm({ ...form, role: e.target.value })}>
              <option value="USER">مستخدم (يمكن أن يكون مالك مجلد)</option>
              <option value="ADMIN">مدير النظام</option>
            </select>
          </div>
        )}
        {!user && <p className="text-xs text-slate-500 bg-iph-gold-cream rounded p-2">بعد الإنشاء، افتح «إعدادات المجلد» لمنح المستخدم صلاحية على المجلدات.</p>}
        {error && <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-sm">{error}</div>}
        <div className="flex gap-3">
          <button type="submit" className={primaryBtn}>حفظ</button>
          <button type="button" className={secondaryBtn} onClick={onClose}>إلغاء</button>
        </div>
      </form>
    </Modal>
  );
};

// After adding a Microsoft user (or pressing "دعوة"): says whether the email went out,
// and always offers the invitation text to copy into Teams, WhatsApp, etc.
const InviteDialog = ({ result, onClose }: { result: InviteResult; onClose: () => void }) => {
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
    sent: { cls: 'bg-emerald-50 border-emerald-200 text-emerald-800', text: `تم إرسال الدعوة إلى ${result.email || 'بريد المستخدم'}.` },
    off: { cls: 'bg-iph-gold-cream border-rule text-text', text: 'إرسال البريد غير مفعل. انسخ النص وأرسله للمستخدم.' },
    failed: { cls: 'bg-rose-50 border-rose-200 text-rose-800', text: 'تعذر إرسال البريد. انسخ النص وأرسله للمستخدم.' },
  }[result.invite];
  return (
    <Modal title="دعوة المستخدم" onClose={onClose}>
      <div className="space-y-4">
        <div className={`p-3 border rounded-lg text-sm ${status.cls}`} role="status">{status.text}</div>
        <div>
          <label className={labelClass} htmlFor="invtext">نص الدعوة</label>
          <textarea id="invtext" readOnly rows={6} className={`${inputClass} text-sm leading-relaxed`} value={result.inviteText} onFocus={e => e.currentTarget.select()} />
        </div>
        <div className="flex gap-3">
          <button type="button" className={primaryBtn} onClick={copy}><Copy className="w-4 h-4" aria-hidden="true" /> {copied ? 'تم النسخ' : 'نسخ النص'}</button>
          <button type="button" className={secondaryBtn} onClick={onClose}>إغلاق</button>
        </div>
      </div>
    </Modal>
  );
};

// Search the company directory (Microsoft 365) and fill in name and email.
// If the server may not search the directory, a note is shown and the email is typed by hand.
const DirectorySearch = ({ onPick }: { onPick: (p: Person) => void }) => {
  const [q, setQ] = useState('');
  const [people, setPeople] = useState<Person[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setPeople([]); setNote(''); return; }
    let active = true;
    const t = setTimeout(async () => {
      setBusy(true);
      try {
        const res = await axios.get(`${API}/microsoft/users`, { ...auth(), params: { q: term } });
        if (active) { setPeople(res.data); setNote(res.data.length ? '' : 'لا توجد نتائج'); }
      } catch (err) {
        if (active) { setPeople([]); setNote(await errorText(err, 'تعذر البحث في دليل الشركة')); }
      } finally {
        if (active) setBusy(false);
      }
    }, 350);
    return () => { active = false; clearTimeout(t); };
  }, [q]);

  return (
    <div>
      <label className={labelClass} htmlFor="udir">بحث في حسابات الشركة</label>
      <div className="relative">
        <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted pointer-events-none" aria-hidden="true" />
        <input id="udir" className={`${inputClass} pr-9`} placeholder="اكتب الاسم أو البريد" value={q} onChange={e => setQ(e.target.value)} autoComplete="off" />
      </div>
      {busy && <p className="text-xs text-text-muted mt-1">جار البحث...</p>}
      {!busy && note && <p className="text-xs text-text-muted mt-1">{note}</p>}
      {people.length > 0 && (
        <ul className="mt-2 max-h-56 overflow-y-auto rounded-lg border border-rule divide-y divide-slate-100 bg-white">
          {people.map(p => (
            <li key={p.email}>
              <button type="button" className="w-full text-right px-3 py-2 hover:bg-iph-gold-cream"
                onClick={() => { onPick(p); setPeople([]); setQ(''); setNote(''); }}>
                <span className="block text-sm font-medium text-text">{p.name || p.email}</span>
                <span className="block text-xs text-text-muted" dir="ltr" style={{ textAlign: 'right' }}>{p.email}{p.jobTitle ? ` · ${p.jobTitle}` : ''}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default ArchiveUsers;
