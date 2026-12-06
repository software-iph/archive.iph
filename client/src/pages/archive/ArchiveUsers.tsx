import { useEffect, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { ArrowRight, Pencil, ShieldCheck, ShieldOff, UserPlus } from 'lucide-react';
import Modal from './Modal';
import {
  API, auth, errorText, formatDate, inputClass, labelClass, primaryBtn, secondaryBtn,
  type ArchiveUser,
} from './archiveApi';

// Folder owners create and manage the users of their archive.
const ArchiveUsers = () => {
  const [users, setUsers] = useState<ArchiveUser[]>([]);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<ArchiveUser | 'new' | null>(null);
  const me = JSON.parse(localStorage.getItem('user') || '{}');
  const isAdmin = me?.role === 'ADMIN';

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
              <th className="p-3 text-right">التحقق بخطوتين</th>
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
                  {u.totpEnabled ? (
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
                  {isAdmin && u.totpEnabled && (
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

      {editing && <UserForm isAdmin={isAdmin} user={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    </div>
  );
};

const UserForm = ({ user, isAdmin, onClose, onSaved }: { user: ArchiveUser | null; isAdmin: boolean; onClose: () => void; onSaved: () => void }) => {
  const [form, setForm] = useState({ name: user?.name || '', email: user?.email || '', password: '', role: 'USER' });
  const [error, setError] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      if (user) await axios.put(`${API}/users/${user.id}`, { name: form.name, email: form.email, password: form.password || undefined }, auth());
      else await axios.post(`${API}/users`, form, auth());
      onSaved();
    } catch (err) {
      setError(await errorText(err, 'تعذر حفظ المستخدم'));
    }
  };

  return (
    <Modal title={user ? 'تعديل مستخدم' : 'مستخدم جديد'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className={labelClass} htmlFor="uname">الاسم الكامل</label>
          <input id="uname" className={inputClass} required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
        </div>
        <div>
          <label className={labelClass} htmlFor="uemail">البريد الإلكتروني (لتسجيل الدخول)</label>
          <input id="uemail" type="email" dir="ltr" className={inputClass} required value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
        </div>
        <div>
          <label className={labelClass} htmlFor="upass">{user ? 'كلمة مرور جديدة (اختياري)' : 'كلمة المرور'}</label>
          <input id="upass" type="password" dir="ltr" autoComplete="new-password" minLength={6} className={inputClass} required={!user}
            value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} />
          <p className="text-xs text-slate-400 mt-1">6 أحرف على الأقل</p>
        </div>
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

export default ArchiveUsers;
