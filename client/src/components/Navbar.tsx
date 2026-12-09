import { useEffect, useState } from 'react';
import axios from 'axios';
import { Link, useLocation } from 'react-router-dom';
import { Archive, BarChart3, History, KeyRound, LogOut, Users } from 'lucide-react';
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
    { path: '/summary', label: 'الملخص', icon: BarChart3 },
    ...(isOwner
      ? [
          { path: '/users', label: 'المستخدمون', icon: Users },
          { path: '/log', label: 'سجل العمليات', icon: History },
        ]
      : []),
  ];

  const isActive = (path: string) => (path === '/' ? location.pathname === '/' : location.pathname.startsWith(path));
  const iconBtnClass = 'text-iph-gold-light hover:text-white w-11 h-11 inline-flex items-center justify-center rounded-lg hover:bg-white/5 transition-colors';

  return (
    <>
      <nav className="fixed top-0 w-full bg-ink text-white z-50 shadow-[0_6px_20px_-12px_rgba(48,10,21,0.6)] pt-[env(safe-area-inset-top)]" aria-label="القائمة الرئيسية">
        <div className="max-w-[1400px] mx-auto px-3 sm:px-6">
          <div className="flex justify-between items-center h-14 md:h-16 gap-3">
            {/* Letterhead */}
            <Link to="/" className="flex items-center gap-2.5 md:gap-3 min-w-0 rounded-lg">
              <span className="bg-sheet rounded-lg p-1 flex items-center justify-center h-10 w-10 md:h-11 md:w-11 ring-1 ring-iph-gold-base/60 shrink-0">
                <img src="/logo.png" alt="IPH" className="h-full w-full object-contain" />
              </span>
              <span className="flex flex-col leading-tight min-w-0 md:border-r md:border-iph-gold-base/40 md:pr-3">
                <span className="font-serif text-base md:text-[17px] font-bold text-white truncate">أرشيف البريد</span>
                <span className="hidden md:block text-[11px] text-iph-gold-light/90">السجل الرسمي للبريد الوارد والصادر</span>
              </span>
            </Link>

            <div className="flex items-center gap-1 md:gap-2">
              {/* Tabs: here from tablet size up, at the bottom of the screen on phones */}
              <div className="hidden md:flex items-center gap-1">
                {links.map(link => {
                  const Icon = link.icon;
                  const active = isActive(link.path);
                  return (
                    <Link
                      key={link.path}
                      to={link.path}
                      aria-current={active ? 'page' : undefined}
                      title={link.label}
                      className={`relative flex items-center gap-2 px-3 h-11 rounded-lg text-sm font-medium transition-colors duration-200 ${
                        active ? 'text-white bg-white/10' : 'text-iph-gold-light hover:text-white hover:bg-white/5'
                      }`}
                    >
                      <Icon className="w-4 h-4" aria-hidden="true" />
                      <span className="hidden lg:inline">{link.label}</span>
                      <span className="lg:hidden sr-only">{link.label}</span>
                      {active && <span className="absolute inset-x-3 -bottom-[10px] h-[3px] rounded-full bg-iph-gold-base" aria-hidden="true" />}
                    </Link>
                  );
                })}
                <div className="border-r border-white/15 h-7 mx-2" aria-hidden="true" />
              </div>
              <span className="text-sm text-iph-gold-light hidden xl:inline max-w-[180px] truncate">{user?.name || user?.email}</span>
              {user?.via !== 'microsoft' && (
                <button onClick={() => setPwOpen(true)} className={iconBtnClass} title="تغيير كلمة المرور" aria-label="تغيير كلمة المرور">
                  <KeyRound className="w-5 h-5" />
                </button>
              )}
              <button onClick={logout} className={iconBtnClass} title="تسجيل الخروج" aria-label="تسجيل الخروج">
                <LogOut className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>
        <div className="gold-rule" aria-hidden="true" />
        {pwOpen && <ChangePassword onClose={() => setPwOpen(false)} />}
      </nav>

      {/* Phones: tabs at the bottom, within thumb reach */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-50 bg-sheet border-t border-rule-strong shadow-[0_-8px_24px_-18px_rgba(48,10,21,0.55)] pb-[env(safe-area-inset-bottom)]"
        aria-label="التنقل"
      >
        <div className="grid" style={{ gridTemplateColumns: `repeat(${links.length}, minmax(0, 1fr))` }}>
          {links.map(link => {
            const Icon = link.icon;
            const active = isActive(link.path);
            return (
              <Link
                key={link.path}
                to={link.path}
                aria-current={active ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center gap-1 h-16 text-[11.5px] font-semibold transition-colors ${
                  active ? 'text-ink' : 'text-text-muted active:bg-iph-gold-cream'
                }`}
              >
                {active && <span className="absolute top-0 inset-x-6 h-[3px] rounded-b-full bg-ink" aria-hidden="true" />}
                <span className={`flex items-center justify-center w-12 h-7 rounded-full transition-colors ${active ? 'bg-iph-gold-cream' : ''}`}>
                  <Icon className="w-5 h-5" aria-hidden="true" />
                </span>
                <span className="truncate max-w-full px-1">{link.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
};

const ChangePassword = ({ onClose }: { onClose: () => void }) => {
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.newPassword !== form.confirm) return setMsg({ ok: false, text: 'كلمتا المرور غير متطابقتين' });
    try {
      const res = await axios.put(`${AUTH_API}/password`, { currentPassword: form.currentPassword, newPassword: form.newPassword }, auth());
      // Other devices are signed out; this browser keeps working with the new session.
      if (res.data?.token) localStorage.setItem('token', res.data.token);
      setMsg({ ok: true, text: 'تم تغيير كلمة المرور، وتم تسجيل الخروج من الأجهزة الأخرى' });
      setForm({ currentPassword: '', newPassword: '', confirm: '' });
    } catch (err) {
      setMsg({ ok: false, text: await errorText(err, 'تعذر تغيير كلمة المرور') });
    }
  };

  return (
    <Modal title="تغيير كلمة المرور" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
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
        <div className="flex gap-3 max-sm:[&>button]:flex-1">
          <button type="submit" className={primaryBtn}>حفظ</button>
          <button type="button" className={secondaryBtn} onClick={onClose}>إغلاق</button>
        </div>
      </form>
    </Modal>
  );
};

export default Navbar;
