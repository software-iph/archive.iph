import React, { useState } from 'react';
import axios from 'axios';
import { Lock, Mail } from 'lucide-react';
import { AUTH_API, errorText, inputClass, labelClass, primaryBtn } from './archive/archiveApi';

const Login = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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
    <div className="min-h-screen bg-paper flex items-stretch justify-center p-3 sm:p-6">
      <div className="sheet w-full max-w-[1500px] min-h-[calc(100vh-1.5rem)] sm:min-h-[calc(100vh-3rem)] overflow-hidden grid md:grid-cols-[1.15fr_1fr]">
        {/* Letterhead panel (right side in RTL) */}
        <div className="ruled-ink text-white p-8 sm:p-14 flex flex-col justify-between gap-10">
          <div className="flex items-center gap-3">
            <span className="bg-sheet rounded-xl p-1.5 h-20 w-20 flex items-center justify-center ring-2 ring-iph-gold-base/70">
              <img src="/logo.png" alt="IPH" className="w-full h-full object-contain" />
            </span>
          </div>
          <div>
            <p className="text-xs font-semibold text-iph-gold-base mb-2">السجل الرسمي</p>
            <h1 className="font-serif text-4xl sm:text-6xl font-bold leading-tight">أرشيف البريد</h1>
            <div className="w-20 h-[3px] bg-iph-gold-base rounded-full my-6" aria-hidden="true" />
            <p className="text-iph-gold-light/90 text-base sm:text-lg leading-relaxed max-w-md">
              حفظ البريد الوارد والصادر مع ملفاته ومرفقاته، في مجلدات لكل مكتب، بصلاحيات واضحة وسجل لكل عملية.
            </p>
          </div>
          <div className="flex gap-3" aria-hidden="true">
            <span className="stamp !bg-transparent !text-iph-gold-light ![box-shadow:none]">وارد</span>
            <span className="stamp !bg-transparent !text-iph-gold-light ![box-shadow:none]">صادر</span>
          </div>
        </div>

        {/* Sign-in form */}
        <div className="p-8 sm:p-16 flex flex-col justify-center">
          <h2 className="register-title text-3xl mb-3">تسجيل الدخول</h2>
          <p className="text-base text-text-muted mb-10">أدخل بريدك الإلكتروني وكلمة المرور للوصول إلى الأرشيف.</p>

          {error && <div className="bg-rose-50 border border-rose-200 text-rose-800 p-3 rounded-lg mb-6 text-sm" role="alert">{error}</div>}

          <form onSubmit={handleLogin} className="space-y-6 w-full max-w-md">
            <div>
              <label htmlFor="email" className={labelClass}>البريد الإلكتروني</label>
              <div className="relative">
                <Mail className="absolute right-3 top-3.5 h-4 w-4 text-text-muted pointer-events-none" aria-hidden="true" />
                <input id="email" type="email" dir="ltr" required autoComplete="username"
                  className={`${inputClass} pr-10 text-left`}
                  value={email} onChange={e => setEmail(e.target.value)} />
              </div>
            </div>
            <div>
              <label htmlFor="password" className={labelClass}>كلمة المرور</label>
              <div className="relative">
                <Lock className="absolute right-3 top-3.5 h-4 w-4 text-text-muted pointer-events-none" aria-hidden="true" />
                <input id="password" type="password" dir="ltr" required autoComplete="current-password"
                  className={`${inputClass} pr-10 text-left`}
                  value={password} onChange={e => setPassword(e.target.value)} />
              </div>
            </div>
            <button type="submit" disabled={loading} className={`${primaryBtn} w-full !min-h-12 text-base`}>
              {loading ? 'جار الدخول...' : 'دخول'}
            </button>
          </form>
          <p className="text-xs text-text-muted mt-8 pt-4 border-t border-dashed border-rule-strong max-w-md">
            لا تملك حسابا؟ اطلب من مالك المجلد أو المسؤول إنشاء حساب لك.
          </p>
        </div>
      </div>
    </div>
  );
};

export default Login;
