import { useEffect, useState } from 'react';
import axios from 'axios';
import { Link, useLocation } from 'react-router-dom';
import { Archive, History, KeyRound, LogOut, Users } from 'lucide-react';
import { logout } from '../api';
import Modal from '../pages/archive/Modal';
import { API, AUTH_API, auth, errorText, inputClass, labelClass, primaryBtn, secondaryBtn } from '../pages/archive/archiveApi';

const Navbar = () => {
  const location = useLocation();
  const user = JSON.parse(localStorage.getItem('user') || '{}');
  const [pwOpen, setPwOpen] = useState(false);
  const [isOwner, setIsOwner] = useState(user?.role === 'ADMIN');

  // Users and the log are only for the main admin and folder owners.
  useEffect(() => {
    axios.get(`${API}/me`, auth()).then(r => setIsOwner(!!r.data.isOwner)).catch(() => {});
  }, []);

  const links = [
    { path: '/', label: 'الأرشيف', icon: Archive },
    ...(isOwner
      ? [
          { path: '/users', label: 'المستخدمون', icon: Users },
          { path: '/log', label: 'سجل العمليات', icon: History },
        ]
      : []),
  ];

  return (
    <nav className="fixed top-0 w-full bg-iph-burgundy text-white shadow-xl z-50">
      <div className="max-w-[1400px] mx-auto px-4">
        <div className="flex justify-between h-16">
          <div className="flex items-center gap-3">
            <div className="bg-white rounded-xl p-1.5 shadow-md flex items-center justify-center h-12 w-12">
              <img src="/logo.png" alt="IPH" className="h-full w-full object-contain" />
            </div>
            <span className="font-semibold text-lg text-iph-gold-light hidden md:block">أرشيف بريد مجلس الإدارة</span>
          </div>

          <div className="flex items-center gap-2">
            {links.map(link => {
              const Icon = link.icon;
              const active = link.path === '/' ? location.pathname === '/' : location.pathname.startsWith(link.path);
              return (
                <Link
                  key={link.path}
                  to={link.path}
                  className={`flex items-center gap-2 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                    active ? 'bg-iph-gold-dark text-white' : 'text-iph-gold-light hover:bg-iph-gold-dark/50 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span className="hidden sm:inline">{link.label}</span>
                </Link>
              );
            })}
            <div className="border-r border-white/20 h-6 mx-2" />
            <span className="text-sm text-iph-gold-light hidden sm:inline">{user?.name || user?.email}</span>
            <button onClick={() => setPwOpen(true)} className="text-iph-gold-light hover:text-white p-2 rounded-md hover:bg-white/5" title="تغيير كلمة المرور" aria-label="تغيير كلمة المرور">
              <KeyRound className="w-5 h-5" />
            </button>
            <button onClick={logout} className="text-iph-gold-light hover:text-red-300 p-2 rounded-md hover:bg-white/5" title="تسجيل الخروج" aria-label="تسجيل الخروج">
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>
      {pwOpen && <ChangePassword onClose={() => setPwOpen(false)} />}
    </nav>
  );
};

const ChangePassword = ({ onClose }: { onClose: () => void }) => {
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.newPassword !== form.confirm) return setMsg({ ok: false, text: 'كلمتا المرور غير متطابقتين' });
    try {
      await axios.put(`${AUTH_API}/password`, { currentPassword: form.currentPassword, newPassword: form.newPassword }, auth());
      setMsg({ ok: true, text: 'تم تغيير كلمة المرور' });
      setForm({ currentPassword: '', newPassword: '', confirm: '' });
    } catch (err) {
      setMsg({ ok: false, text: await errorText(err, 'تعذر تغيير كلمة المرور') });
    }
  };

  return (
    <Modal title="تغيير كلمة المرور" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4 text-slate-900">
        <div>
          <label className={labelClass} htmlFor="cur">كلمة المرور الحالية</label>
          <input id="cur" type="password" dir="ltr" className={inputClass} required value={form.currentPassword} onChange={e => setForm({ ...form, currentPassword: e.target.value })} />
        </div>
        <div>
          <label className={labelClass} htmlFor="new">كلمة المرور الجديدة</label>
          <input id="new" type="password" dir="ltr" minLength={6} autoComplete="new-password" className={inputClass} required value={form.newPassword} onChange={e => setForm({ ...form, newPassword: e.target.value })} />
        </div>
        <div>
          <label className={labelClass} htmlFor="conf">تأكيد كلمة المرور الجديدة</label>
          <input id="conf" type="password" dir="ltr" minLength={6} autoComplete="new-password" className={inputClass} required value={form.confirm} onChange={e => setForm({ ...form, confirm: e.target.value })} />
        </div>
        {msg && <div className={`p-3 rounded-lg text-sm border ${msg.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-rose-50 border-rose-200 text-rose-700'}`}>{msg.text}</div>}
        <div className="flex gap-3">
          <button type="submit" className={primaryBtn}>حفظ</button>
          <button type="button" className={secondaryBtn} onClick={onClose}>إغلاق</button>
        </div>
      </form>
    </Modal>
  );
};

export default Navbar;
