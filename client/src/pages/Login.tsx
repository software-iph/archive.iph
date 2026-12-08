import React, { useCallback, useEffect, useState, type ReactNode } from 'react';
import axios from 'axios';
import { ArrowRight, Eye, EyeOff, FolderTree, History, Lock, Mail, ShieldCheck } from 'lucide-react';
import { AUTH_API, errorText, fetchAuthOptions, labelClass } from './archive/archiveApi';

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
  // Admins and folder owners get a second step with an authenticator app.
  const [stage, setStage] = useState<'password' | 'setup' | 'verify'>('password');
  const [mfaToken, setMfaToken] = useState('');
  // Sign in with Microsoft: everyone except the main admin, when the server has it turned on.
  const [microsoft, setMicrosoft] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const finish = (data: { token: string; user: unknown }) => {
    localStorage.setItem('token', data.token);
    localStorage.setItem('user', JSON.stringify(data.user));
    window.location.href = '/';
  };

  useEffect(() => {
    fetchAuthOptions().then(o => setMicrosoft(o.microsoft));
    // Back from Microsoft: /login#ms_ticket=... or /login#ms_error=...
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const ticket = hash.get('ms_ticket');
    const msError = hash.get('ms_error');
    if (!ticket && !msError) return;
    window.history.replaceState(null, '', window.location.pathname);
    if (msError) {
      setError(MS_ERRORS[msError] || MS_ERRORS.microsoft);
      return;
    }
    setLoading(true);
    axios.post(`${AUTH_API}/microsoft/exchange`, { ticket })
      .then(res => finish(res.data))
      .catch(async err => {
        setError(await errorText(err, 'تعذر الدخول بحساب Microsoft'));
        setLoading(false);
      });
  }, []);

  const signInWithMicrosoft = () => {
    setLoading(true);
    window.location.href = `${AUTH_API}/microsoft/start?origin=${encodeURIComponent(window.location.origin)}`;
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await axios.post(`${AUTH_API}/login`, { email, password });
      if (res.data.mfa) {
        setMfaToken(res.data.mfaToken);
        setStage(res.data.mfa);
        setPassword('');
        setLoading(false);
        return;
      }
      finish(res.data);
    } catch (err) {
      setError(await errorText(err, 'تعذر الاتصال بالخادم'));
      setLoading(false);
    }
  };

  const restart = useCallback((message = '') => {
    setStage('password');
    setMfaToken('');
    setError(message);
  }, []);

  if (stage !== 'password') {
    return (
      <LoginShell>
        <MfaStep stage={stage} mfaToken={mfaToken} onDone={finish} onRestart={restart} />
      </LoginShell>
    );
  }

  return (
    <LoginShell>
          <h2 className="font-serif text-3xl font-bold text-ink">تسجيل الدخول</h2>
          <p className="text-text-muted mt-2 mb-9">{microsoft ? 'ادخل بحساب الشركة (Microsoft).' : 'مرحبا بك، أدخل بياناتك للمتابعة.'}</p>

          {error && <div className="bg-rose-50 border border-rose-200 text-rose-800 px-4 py-3 rounded-xl mb-6 text-sm" role="alert">{error}</div>}

          {microsoft && (
            <>
              <button type="button" onClick={signInWithMicrosoft} disabled={loading}
                className="w-full min-h-12 rounded-xl bg-ink text-white font-semibold text-base inline-flex items-center justify-center gap-3 shadow-[0_8px_20px_-10px_rgba(84,28,44,0.8)] hover:bg-ink-hover transition-colors duration-200 disabled:opacity-60 disabled:cursor-not-allowed">
                <MicrosoftLogo />
                {loading ? 'جار التحويل...' : 'الدخول بحساب Microsoft'}
              </button>
              <div className="mt-8 text-center">
                <button type="button" className="text-sm font-medium text-seal-text hover:text-ink underline underline-offset-4 min-h-10"
                  onClick={() => setShowPassword(v => !v)} aria-expanded={showPassword}>
                  {showPassword ? 'إخفاء' : 'دخول مدير النظام بكلمة المرور'}
                </button>
              </div>
            </>
          )}

          {(!microsoft || showPassword) && (
          <form onSubmit={handleLogin} className={`space-y-5 ${microsoft ? 'mt-4 pt-6 border-t border-dashed border-rule-strong' : ''}`}>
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
          )}

          <div className="mt-10 flex items-start gap-3 rounded-xl bg-iph-gold-cream border border-rule px-4 py-3">
            <ShieldCheck className="w-5 h-5 text-seal-text shrink-0 mt-0.5" aria-hidden="true" />
            <p className="text-sm text-text-muted">لا تملك حسابا؟ اطلب من مالك المجلد أو المسؤول إنشاء حساب لك.</p>
          </div>
    </LoginShell>
  );
};

// Messages for /login#ms_error=... (sent by the server after Microsoft sign-in).
const MS_ERRORS: Record<string, string> = {
  no_account: 'لا يوجد حساب في الأرشيف لبريدك. اطلب من مالك المجلد أو المسؤول إضافتك.',
  disabled: 'هذا الحساب موقوف.',
  admin: 'مدير النظام يدخل بكلمة المرور والتحقق بخطوتين.',
  denied: 'تم إلغاء الدخول بحساب Microsoft.',
  expired: 'انتهت المهلة، حاول مرة أخرى.',
  off: 'الدخول بحساب Microsoft غير مفعل.',
  microsoft: 'تعذر الدخول بحساب Microsoft. حاول مرة أخرى أو تواصل مع المسؤول.',
};

const MicrosoftLogo = () => (
  <svg width="18" height="18" viewBox="0 0 21 21" aria-hidden="true">
    <rect x="1" y="1" width="9" height="9" fill="#f25022" />
    <rect x="11" y="1" width="9" height="9" fill="#7fba00" />
    <rect x="1" y="11" width="9" height="9" fill="#00a4ef" />
    <rect x="11" y="11" width="9" height="9" fill="#ffb900" />
  </svg>
);

// Page frame shared by the password step and the authenticator step.
const LoginShell = ({ children }: { children: ReactNode }) => (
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

          {children}
        </div>
      </main>
    </div>
);

const codeClass =
  'w-full min-h-14 bg-white border border-rule-strong rounded-xl px-4 text-center text-2xl font-semibold tracking-[0.5em] tabular-nums text-ink placeholder:text-rule-strong transition-colors duration-150 hover:border-seal focus:outline-none focus:border-ink focus:ring-4 focus:ring-seal/20';

type MfaProps = {
  stage: 'setup' | 'verify';
  mfaToken: string;
  onDone: (data: { token: string; user: unknown }) => void;
  onRestart: (message?: string) => void;
};

// Second step: scan the QR code the first time, then type the 6-digit code.
const MfaStep = ({ stage, mfaToken, onDone, onRestart }: MfaProps) => {
  const [setup, setSetup] = useState<{ qr: string; secret: string; issuer: string; account: string } | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showKey, setShowKey] = useState(false);

  useEffect(() => {
    if (stage !== 'setup') return;
    let active = true;
    axios.post(`${AUTH_API}/mfa/setup`, { mfaToken })
      .then(r => { if (active) setSetup(r.data); })
      .catch(async err => {
        if (!active) return;
        if (axios.isAxiosError(err) && err.response?.status === 401) return onRestart(await errorText(err, 'انتهت المهلة، سجل الدخول مرة أخرى'));
        setError(await errorText(err, 'تعذر إنشاء رمز QR'));
      });
    return () => { active = false; };
  }, [stage, mfaToken, onRestart]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await axios.post(`${AUTH_API}/mfa/verify`, { mfaToken, code });
      onDone(res.data);
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 401) return onRestart(await errorText(err, 'انتهت المهلة، سجل الدخول مرة أخرى'));
      setError(await errorText(err, 'الرمز غير صحيح'));
      setCode('');
      setLoading(false);
    }
  };

  return (
    <>
      <span className="inline-flex items-center gap-2 text-xs font-semibold text-seal-text bg-iph-gold-cream border border-rule rounded-full px-3 py-1 mb-4">
        <ShieldCheck className="w-4 h-4" aria-hidden="true" /> التحقق بخطوتين
      </span>
      <h2 className="font-serif text-3xl font-bold text-ink">
        {stage === 'setup' ? 'تفعيل تطبيق التحقق' : 'أدخل رمز التحقق'}
      </h2>
      <p className="text-text-muted mt-2 mb-7">
        {stage === 'setup'
          ? 'حسابك يدير مجلدات، لذلك يلزم رمز من هاتفك عند كل دخول. يتم هذا مرة واحدة فقط.'
          : 'افتح تطبيق Google Authenticator في هاتفك وأدخل الرمز المكون من 6 أرقام.'}
      </p>

      {stage === 'setup' && (
        <ol className="space-y-5 mb-7">
          <li className="flex gap-3">
            <span className="shrink-0 w-7 h-7 rounded-full bg-ink text-white text-sm font-bold flex items-center justify-center">1</span>
            <p className="text-sm text-text pt-1">ثبّت تطبيق <b>Google Authenticator</b> على هاتفك من متجر التطبيقات.</p>
          </li>
          <li className="flex gap-3">
            <span className="shrink-0 w-7 h-7 rounded-full bg-ink text-white text-sm font-bold flex items-center justify-center">2</span>
            <div className="flex-1 min-w-0">
              <p className="text-sm text-text pt-1">في التطبيق اضغط <b>+</b> ثم <b>مسح رمز QR</b>، ووجّه الكاميرا إلى هذا الرمز:</p>
              <div className="mt-3 w-[200px] h-[200px] rounded-xl border border-rule bg-white p-2 flex items-center justify-center">
                {setup ? <img src={setup.qr} alt="رمز QR لتطبيق التحقق" className="w-full h-full" /> : <span className="text-xs text-text-muted">جار التحميل...</span>}
              </div>
              {setup && (
                <div className="mt-2">
                  <button type="button" className="text-xs font-medium text-seal-text hover:text-ink underline underline-offset-4 min-h-8" onClick={() => setShowKey(v => !v)}>
                    {showKey ? 'إخفاء المفتاح' : 'لا يمكنك المسح؟ أدخل المفتاح يدويا'}
                  </button>
                  {showKey && (
                    <div className="mt-1 text-xs text-text-muted space-y-1">
                      <div>الحساب: <span dir="ltr" className="text-text">{setup.account}</span></div>
                      <div dir="ltr" className="font-mono text-sm text-ink bg-paper border border-rule rounded-lg px-3 py-2 text-left select-all break-all">{setup.secret}</div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </li>
          <li className="flex gap-3">
            <span className="shrink-0 w-7 h-7 rounded-full bg-ink text-white text-sm font-bold flex items-center justify-center">3</span>
            <p className="text-sm text-text pt-1">أدخل الرمز الظاهر في التطبيق لتأكيد التفعيل.</p>
          </li>
        </ol>
      )}

      {error && <div className="bg-rose-50 border border-rose-200 text-rose-800 px-4 py-3 rounded-xl mb-5 text-sm" role="alert">{error}</div>}

      <form onSubmit={submit} className="space-y-5">
        <div>
          <label htmlFor="code" className={labelClass}>رمز التحقق</label>
          <input id="code" dir="ltr" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required autoFocus
            placeholder="000000" className={codeClass} value={code}
            onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} />
        </div>
        <button type="submit" disabled={loading || code.length !== 6 || (stage === 'setup' && !setup)}
          className="w-full min-h-12 rounded-xl bg-ink text-white font-semibold text-base shadow-[0_8px_20px_-10px_rgba(84,28,44,0.8)] hover:bg-ink-hover transition-colors duration-200 disabled:opacity-60 disabled:cursor-not-allowed">
          {loading ? 'جار التحقق...' : stage === 'setup' ? 'تفعيل ودخول' : 'تحقق ودخول'}
        </button>
      </form>

      <div className="mt-8 pt-5 border-t border-dashed border-rule-strong flex flex-wrap items-center justify-between gap-2 text-sm">
        <button type="button" className="inline-flex items-center gap-1 font-medium text-seal-text hover:text-ink min-h-10" onClick={() => onRestart()}>
          <ArrowRight className="w-4 h-4" aria-hidden="true" /> الرجوع لتسجيل الدخول
        </button>
        {stage === 'verify' && <span className="text-text-muted text-xs">فقدت هاتفك؟ تواصل مع مدير النظام.</span>}
      </div>
    </>
  );
};

export default Login;
