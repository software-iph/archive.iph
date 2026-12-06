import React, { useState } from 'react';
import axios from 'axios';
import { Eye, EyeOff, FolderTree, History, Lock, Mail, ShieldCheck } from 'lucide-react';
import { AUTH_API, errorText, labelClass } from './archive/archiveApi';

const FEATURES = [
  { icon: FolderTree, title: 'مجلدات لكل مكتب', text: 'مجلد رئيسي لكل مالك، وداخله مجلدات فرعية.' },
  { icon: ShieldCheck, title: 'صلاحيات واضحة', text: 'عرض وإضافة وتعديل وحذف لكل مستخدم في كل مجلد.' },
  { icon: History, title: 'سجل لكل عملية', text: 'كل إضافة أو تعديل أو حذف محفوظ بالوقت والمستخدم.' },
];

const fieldClass =
  'w-full min-h-12 bg-white border border-rule-strong rounded-xl pr-11 pl-4 text-[15px] text-text text-left placeholder:text-text-muted/60 transition-colors duration-150 hover:border-seal focus:outline-none focus:border-ink focus:ring-4 focus:ring-seal/20';

const Login = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await axios.post(`${AUTH_API}/login`, { email, password });
      localStorage.setItem('token', res.data.token);
      localStorage.setItem('user', JSON.stringify(res.data.user));
      window.location.href = '/';
    } catch (err) {
      setError(await errorText(err, 'تعذر الاتصال بالخادم'));
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-sheet">
      {/* Brand side (right in RTL) */}
      <aside className="relative hidden lg:flex flex-col justify-between overflow-hidden bg-ink text-white px-14 xl:px-20 py-14">
        {/* soft light + large logo watermark */}
        <div className="absolute inset-0 bg-[radial-gradient(90%_70%_at_100%_0%,rgba(212,170,128,0.20),transparent_60%),radial-gradient(70%_60%_at_0%_100%,rgba(48,10,21,0.9),transparent_70%)]" aria-hidden="true" />
        <img src="/logo.png" alt="" aria-hidden="true" className="absolute -left-24 -bottom-24 w-[520px] opacity-[0.07] grayscale brightness-[3] pointer-events-none select-none" />

        <div className="relative flex items-center gap-4">
          <span className="bg-sheet rounded-2xl p-2 h-16 w-16 flex items-center justify-center ring-2 ring-iph-gold-base/60 shadow-lg">
            <img src="/logo.png" alt="IPH" className="w-full h-full object-contain" />
          </span>
          <span className="text-iph-gold-light text-sm leading-tight">نظام الأرشفة<br /><span className="text-white/70">السجل الرسمي</span></span>
        </div>

        <div className="relative max-w-lg">
          <h1 className="font-serif text-5xl xl:text-6xl font-bold leading-tight">أرشيف البريد</h1>
          <div className="w-20 h-[3px] bg-iph-gold-base rounded-full mt-5 mb-6" aria-hidden="true" />
          <p className="text-lg leading-relaxed text-iph-gold-light/90">
            حفظ البريد الوارد والصادر مع ملفاته ومرفقاته في مكان واحد، والوصول إليه بسرعة عند الحاجة.
          </p>

          <ul className="mt-10 space-y-5">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex items-start gap-4">
                <span className="shrink-0 w-11 h-11 rounded-xl bg-white/[0.07] ring-1 ring-iph-gold-base/30 flex items-center justify-center text-iph-gold-base">
                  <Icon className="w-5 h-5" aria-hidden="true" />
                </span>
                <span>
                  <span className="block font-semibold text-white">{title}</span>
                  <span className="block text-sm text-white/65 mt-0.5">{text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-white/45">© {new Date().getFullYear()} IPH — للاستخدام الداخلي فقط</p>
      </aside>

      {/* Sign-in side */}
      <main className="flex items-center justify-center px-6 py-12 sm:px-12 bg-paper lg:bg-sheet">
        <div className="w-full max-w-[420px]">
          {/* Small-screen header */}
          <div className="lg:hidden flex flex-col items-center text-center mb-10">
            <span className="bg-sheet rounded-2xl p-2 h-20 w-20 flex items-center justify-center ring-2 ring-iph-gold-base/60 shadow-md mb-4">
              <img src="/logo.png" alt="IPH" className="w-full h-full object-contain" />
            </span>
            <p className="font-serif text-3xl font-bold text-ink">أرشيف البريد</p>
          </div>

          <h2 className="font-serif text-3xl font-bold text-ink">تسجيل الدخول</h2>
          <p className="text-text-muted mt-2 mb-9">مرحبا بك، أدخل بياناتك للمتابعة.</p>

          {error && <div className="bg-rose-50 border border-rose-200 text-rose-800 px-4 py-3 rounded-xl mb-6 text-sm" role="alert">{error}</div>}

          <form onSubmit={handleLogin} className="space-y-5">
            <div>
              <label htmlFor="email" className={labelClass}>البريد الإلكتروني</label>
              <div className="relative">
                <Mail className="absolute right-4 top-1/2 -translate-y-1/2 h-[18px] w-[18px] text-text-muted pointer-events-none" aria-hidden="true" />
                <input id="email" type="email" dir="ltr" required autoComplete="username" placeholder="name@iph.ly"
                  className={fieldClass} value={email} onChange={e => setEmail(e.target.value)} />
              </div>
            </div>
            <div>
              <label htmlFor="password" className={labelClass}>كلمة المرور</label>
              <div className="relative">
                <Lock className="absolute right-4 top-1/2 -translate-y-1/2 h-[18px] w-[18px] text-text-muted pointer-events-none" aria-hidden="true" />
                <input id="password" type={showPw ? 'text' : 'password'} dir="ltr" required autoComplete="current-password"
                  className={`${fieldClass} !pl-12`} value={password} onChange={e => setPassword(e.target.value)} />
                <button type="button" onClick={() => setShowPw(v => !v)}
                  className="absolute left-1.5 top-1/2 -translate-y-1/2 w-10 h-10 inline-flex items-center justify-center rounded-lg text-text-muted hover:text-ink hover:bg-iph-gold-cream transition-colors"
                  aria-label={showPw ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}>
                  {showPw ? <EyeOff className="w-[18px] h-[18px]" /> : <Eye className="w-[18px] h-[18px]" />}
                </button>
              </div>
            </div>
            <button type="submit" disabled={loading}
              className="w-full min-h-12 mt-2 rounded-xl bg-ink text-white font-semibold text-base shadow-[0_8px_20px_-10px_rgba(84,28,44,0.8)] hover:bg-ink-hover transition-colors duration-200 disabled:opacity-60 disabled:cursor-not-allowed">
              {loading ? 'جار الدخول...' : 'دخول'}
            </button>
          </form>

          <div className="mt-10 flex items-start gap-3 rounded-xl bg-iph-gold-cream border border-rule px-4 py-3">
            <ShieldCheck className="w-5 h-5 text-seal-text shrink-0 mt-0.5" aria-hidden="true" />
            <p className="text-sm text-text-muted">لا تملك حسابا؟ اطلب من مالك المجلد أو المسؤول إنشاء حساب لك.</p>
          </div>
        </div>
      </main>
    </div>
  );
};

export default Login;
