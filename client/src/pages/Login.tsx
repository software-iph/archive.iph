import React, { useCallback, useEffect, useState, type ReactNode } from 'react';
import axios from 'axios';
import { ArrowLeft, ArrowRight, Eye, EyeOff, FolderTree, Hash, Languages, Lock, Mail, ShieldCheck } from 'lucide-react';
import { AUTH_API, errorText, fetchAuthOptions, labelClass } from './archive/archiveApi';
import { finishSignIn } from '../api';
import { isAr, setLang, t } from '../i18n';

const FEATURES = [
  { icon: Hash, title: t('رمز لكل مستند', 'A code for every document'), text: t('أرقام متسلسلة حسب الإدارة والنوع والإصدار.', 'Serial numbers by department, type and version.') },
  { icon: FolderTree, title: t('أرشيف البريد الرسمي', 'Official mail archive'), text: t('البريد الوارد والصادر مع مرفقاته في مجلدات لكل مكتب.', 'Incoming and outgoing mail with attachments, in folders per office.') },
  { icon: ShieldCheck, title: t('صلاحيات وسجل لكل عملية', 'Permissions and a full log'), text: t('كل إضافة أو تعديل محفوظ بالوقت والمستخدم.', 'Every change is kept with its time and user.') },
];

const fieldClass =
  'w-full min-h-12 bg-white border border-rule-strong rounded-xl ps-11 pe-4 text-[15px] text-text text-start placeholder:text-text-muted/60 transition-colors duration-150 hover:border-seal focus:outline-none focus:border-ink focus:ring-4 focus:ring-seal/20';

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

  const finish = (data: { token: string; user: unknown }) => { void finishSignIn(data as any); };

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
        setError(await errorText(err, t('تعذر الدخول بحساب Microsoft', 'Could not sign in with Microsoft')));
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
      setError(await errorText(err, t('تعذر الاتصال بالخادم', 'Could not reach the server')));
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
          <h2 className="font-serif text-3xl font-bold text-ink mt-1">{t('تسجيل الدخول', 'Sign in')}</h2>
          <p className="text-text-muted mt-2 mb-9">{microsoft ? t('ادخل بحساب الشركة (Microsoft).', 'Use your company (Microsoft) account.') : t('أدخل بياناتك للمتابعة.', 'Enter your details to continue.')}</p>

          {error && <div className="bg-rose-50 border border-rose-200 text-rose-800 px-4 py-3 rounded-xl mb-6 text-sm" role="alert">{error}</div>}

          {microsoft && (
            <>
              <button type="button" onClick={signInWithMicrosoft} disabled={loading}
                className="w-full min-h-[52px] rounded-xl bg-ink text-white font-semibold text-base inline-flex items-center justify-center gap-3 shadow-[0_10px_24px_-12px_rgba(84,28,44,0.9)] hover:bg-ink-hover transition-colors duration-200 disabled:opacity-60 disabled:cursor-not-allowed">
                <span className="bg-white rounded-md p-1 inline-flex"><MicrosoftLogo /></span>
                {loading ? t('جار التحويل...', 'Redirecting...') : t('الدخول بحساب Microsoft', 'Sign in with Microsoft')}
              </button>
              <div className="mt-8 text-center">
                <button type="button" className="text-sm font-medium text-seal-text hover:text-ink underline underline-offset-4 min-h-10"
                  onClick={() => setShowPassword(v => !v)} aria-expanded={showPassword}>
                  {showPassword ? t('إخفاء', 'Hide') : t('دخول مدير النظام بكلمة المرور', 'Main admin: sign in with password')}
                </button>
              </div>
            </>
          )}

          {(!microsoft || showPassword) && (
          <form onSubmit={handleLogin} className={`space-y-5 ${microsoft ? 'mt-4 pt-6 border-t border-dashed border-rule-strong' : ''}`}>
            <div>
              <label htmlFor="email" className={labelClass}>{t('البريد الإلكتروني', 'Email')}</label>
              <div className="relative">
                <Mail className="absolute start-4 top-1/2 -translate-y-1/2 h-[18px] w-[18px] text-text-muted pointer-events-none" aria-hidden="true" />
                <input id="email" type="email" dir="ltr" required autoComplete="username" placeholder="name@iph-ly.com"
                  className={`${fieldClass} ${isAr ? 'text-right' : ''}`} value={email} onChange={e => setEmail(e.target.value)} />
              </div>
            </div>
            <div>
              <label htmlFor="password" className={labelClass}>{t('كلمة المرور', 'Password')}</label>
              <div className="relative">
                <Lock className="absolute start-4 top-1/2 -translate-y-1/2 h-[18px] w-[18px] text-text-muted pointer-events-none" aria-hidden="true" />
                <input id="password" type={showPw ? 'text' : 'password'} dir="ltr" required autoComplete="current-password"
                  className={`${fieldClass} !pe-12 ${isAr ? 'text-right' : ''}`} value={password} onChange={e => setPassword(e.target.value)} />
                <button type="button" onClick={() => setShowPw(v => !v)}
                  className="absolute end-1.5 top-1/2 -translate-y-1/2 w-10 h-10 inline-flex items-center justify-center rounded-lg text-text-muted hover:text-ink hover:bg-iph-gold-cream transition-colors"
                  aria-label={showPw ? t('إخفاء كلمة المرور', 'Hide password') : t('إظهار كلمة المرور', 'Show password')}>
                  {showPw ? <EyeOff className="w-[18px] h-[18px]" /> : <Eye className="w-[18px] h-[18px]" />}
                </button>
              </div>
            </div>
            <button type="submit" disabled={loading}
              className="w-full min-h-[52px] mt-2 rounded-xl bg-ink text-white font-semibold text-base shadow-[0_10px_24px_-12px_rgba(84,28,44,0.9)] hover:bg-ink-hover transition-colors duration-200 disabled:opacity-60 disabled:cursor-not-allowed">
              {loading ? t('جار الدخول...', 'Signing in...') : t('دخول', 'Sign in')}
            </button>
          </form>
          )}

          <div className="mt-10 flex items-start gap-3 rounded-xl bg-iph-gold-cream border border-rule px-4 py-3">
            <ShieldCheck className="w-5 h-5 text-seal-text shrink-0 mt-0.5" aria-hidden="true" />
            <p className="text-sm text-text-muted">{t('لا تملك حسابا؟ اطلب من مدير النظام أو مالك المجلد إنشاء حساب لك.', 'No account? Ask the main admin or a folder owner to create one for you.')}</p>
          </div>
    </LoginShell>
  );
};

// Messages for /login#ms_error=... (sent by the server after Microsoft sign-in).
const MS_ERRORS: Record<string, string> = {
  no_account: t('لا يوجد حساب لبريدك في النظام. اطلب من مدير النظام أو مالك المجلد إضافتك.', 'There is no account for your email. Ask the main admin or a folder owner to add you.'),
  disabled: t('هذا الحساب موقوف.', 'This account is disabled.'),
  admin: t('مدير النظام يدخل بكلمة المرور والتحقق بخطوتين.', 'The main admin signs in with a password and the authenticator.'),
  denied: t('تم إلغاء الدخول بحساب Microsoft.', 'Microsoft sign-in was cancelled.'),
  expired: t('انتهت المهلة، حاول مرة أخرى.', 'Time ran out, please try again.'),
  off: t('الدخول بحساب Microsoft غير مفعل.', 'Microsoft sign-in is not turned on.'),
  microsoft: t('تعذر الدخول بحساب Microsoft. حاول مرة أخرى أو تواصل مع المسؤول.', 'Could not sign in with Microsoft. Try again or contact the administrator.'),
};

const MicrosoftLogo = () => (
  <svg width="16" height="16" viewBox="0 0 21 21" aria-hidden="true">
    <rect x="1" y="1" width="9" height="9" fill="#f25022" />
    <rect x="11" y="1" width="9" height="9" fill="#7fba00" />
    <rect x="1" y="11" width="9" height="9" fill="#00a4ef" />
    <rect x="11" y="11" width="9" height="9" fill="#ffb900" />
  </svg>
);

const LangSwitch = ({ className = '' }: { className?: string }) => (
  <button type="button" onClick={() => setLang(isAr ? 'en' : 'ar')}
    className={`inline-flex items-center gap-2 h-10 px-3 rounded-lg text-sm font-semibold transition-colors ${className}`}
    aria-label={t('Switch to English', 'التبديل إلى العربية')}>
    <Languages className="w-4 h-4" aria-hidden="true" />
    <span lang={isAr ? 'en' : 'ar'}>{isAr ? 'English' : 'العربية'}</span>
  </button>
);

// Page frame shared by the password step and the authenticator step.
const LoginShell = ({ children }: { children: ReactNode }) => (
    <div className="min-h-screen grid lg:grid-cols-[1.05fr_1fr] bg-sheet">
      {/* Brand side */}
      <aside className="relative hidden lg:flex flex-col justify-between overflow-hidden ruled-ink text-white px-14 xl:px-20 py-14">
        <div className="absolute inset-0 bg-[radial-gradient(70%_60%_at_0%_100%,rgba(48,10,21,0.9),transparent_70%)]" aria-hidden="true" />
        <img src="/logo.png" alt="" aria-hidden="true" className="absolute -end-24 -bottom-24 w-[520px] opacity-[0.07] grayscale brightness-[3] pointer-events-none select-none" />

        <div className="relative flex items-center gap-4">
          <span className="bg-sheet rounded-2xl p-2 h-16 w-16 flex items-center justify-center ring-2 ring-iph-gold-base/60 shadow-lg">
            <img src="/logo.png" alt="IPH" className="w-full h-full object-contain" />
          </span>
          <span className="text-iph-gold-light text-sm leading-tight">IPH<br /><span className="text-white/70">{t('السجل الرسمي', 'Official register')}</span></span>
        </div>

        <div className="relative max-w-lg">
          <h1 className="font-serif text-5xl xl:text-6xl font-bold leading-tight">{t('الترميز والأرشيف', 'Coding & Archive')}</h1>
          <div className="w-20 h-[3px] bg-iph-gold-base rounded-full mt-5 mb-6" aria-hidden="true" />
          <p className="text-lg leading-relaxed text-iph-gold-light/90">
            {t('رموز المستندات الرسمية وأرشيف البريد الوارد والصادر، في نظام واحد.', 'Official document codes and the incoming and outgoing mail archive, in one system.')}
          </p>

          {/* A sample issued code: the system's signature object */}
          <div className="mt-9 inline-flex items-center gap-3 rounded-xl bg-white/[0.06] ring-1 ring-iph-gold-base/30 px-4 py-3" aria-hidden="true">
            <span className="text-[11px] font-semibold text-iph-gold-base">{t('مثال', 'Example')}</span>
            <span className="code-mono text-[15px] text-white">L3-IPH-POA-EDD-DTD-26-0001-1.0</span>
          </div>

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

        <p className="relative text-xs text-white/45">© {new Date().getFullYear()} IPH — {t('للاستخدام الداخلي فقط', 'internal use only')}</p>
      </aside>

      {/* Sign-in side */}
      <main className="relative flex items-center justify-center px-6 py-16 sm:px-12 bg-paper lg:bg-sheet">
        <LangSwitch className="absolute top-4 end-4 text-seal-text hover:text-ink hover:bg-iph-gold-cream" />
        <div className="w-full max-w-[420px] fade-in">
          {/* Small-screen header */}
          <div className="lg:hidden flex flex-col items-center text-center mb-10">
            <span className="bg-sheet rounded-2xl p-2 h-20 w-20 flex items-center justify-center ring-2 ring-iph-gold-base/60 shadow-md mb-4">
              <img src="/logo.png" alt="IPH" className="w-full h-full object-contain" />
            </span>
            <p className="font-serif text-3xl font-bold text-ink">{t('الترميز والأرشيف', 'Coding & Archive')}</p>
            <p className="text-sm text-text-muted mt-1">IPH</p>
          </div>

          {children}
        </div>
      </main>
    </div>
);

const BackIcon = isAr ? ArrowRight : ArrowLeft;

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
        if (axios.isAxiosError(err) && err.response?.status === 401) return onRestart(await errorText(err, t('انتهت المهلة، سجل الدخول مرة أخرى', 'Time ran out, please sign in again')));
        setError(await errorText(err, t('تعذر إنشاء رمز QR', 'Could not create the QR code')));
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
      if (axios.isAxiosError(err) && err.response?.status === 401) return onRestart(await errorText(err, t('انتهت المهلة، سجل الدخول مرة أخرى', 'Time ran out, please sign in again')));
      setError(await errorText(err, t('الرمز غير صحيح', 'Wrong code')));
      setCode('');
      setLoading(false);
    }
  };

  return (
    <>
      <span className="inline-flex items-center gap-2 text-xs font-semibold text-seal-text bg-iph-gold-cream border border-rule rounded-full px-3 py-1 mb-4">
        <ShieldCheck className="w-4 h-4" aria-hidden="true" /> {t('التحقق بخطوتين', 'Two-step sign-in')}
      </span>
      <h2 className="font-serif text-3xl font-bold text-ink">
        {stage === 'setup' ? t('تفعيل تطبيق التحقق', 'Set up the authenticator') : t('أدخل رمز التحقق', 'Enter the code')}
      </h2>
      <p className="text-text-muted mt-2 mb-7">
        {stage === 'setup'
          ? t('حسابك يدير النظام أو مجلدات، لذلك يلزم رمز من هاتفك عند كل دخول. يتم هذا مرة واحدة فقط.', 'Your account manages the system or folders, so each sign-in needs a code from your phone. You set this up once.')
          : t('افتح تطبيق Google Authenticator في هاتفك وأدخل الرمز المكون من 6 أرقام.', 'Open Google Authenticator on your phone and type the 6-digit code.')}
      </p>

      {stage === 'setup' && (
        <ol className="space-y-5 mb-7">
          <li className="flex gap-3">
            <span className="shrink-0 w-7 h-7 rounded-full bg-ink text-white text-sm font-bold flex items-center justify-center">1</span>
            <p className="text-sm text-text pt-1">{t('ثبّت تطبيق', 'Install')} <b>Google Authenticator</b> {t('على هاتفك من متجر التطبيقات.', 'on your phone from the app store.')}</p>
          </li>
          <li className="flex gap-3">
            <span className="shrink-0 w-7 h-7 rounded-full bg-ink text-white text-sm font-bold flex items-center justify-center">2</span>
            <div className="flex-1 min-w-0">
              <p className="text-sm text-text pt-1">{t('في التطبيق اضغط', 'In the app tap')} <b>+</b> {t('ثم', 'then')} <b>{t('مسح رمز QR', 'Scan a QR code')}</b>{t('، ووجّه الكاميرا إلى هذا الرمز:', ', and point the camera at this code:')}</p>
              <div className="mt-3 w-[200px] h-[200px] rounded-xl border border-rule bg-white p-2 flex items-center justify-center">
                {setup ? <img src={setup.qr} alt={t('رمز QR لتطبيق التحقق', 'QR code for the authenticator app')} className="w-full h-full" /> : <span className="text-xs text-text-muted">{t('جار التحميل...', 'Loading...')}</span>}
              </div>
              {setup && (
                <div className="mt-2">
                  <button type="button" className="text-xs font-medium text-seal-text hover:text-ink underline underline-offset-4 min-h-8" onClick={() => setShowKey(v => !v)}>
                    {showKey ? t('إخفاء المفتاح', 'Hide the key') : t('لا يمكنك المسح؟ أدخل المفتاح يدويا', "Can't scan? Enter the key by hand")}
                  </button>
                  {showKey && (
                    <div className="mt-1 text-xs text-text-muted space-y-1">
                      <div>{t('الحساب:', 'Account:')} <span dir="ltr" className="text-text">{setup.account}</span></div>
                      <div dir="ltr" className="font-mono text-sm text-ink bg-paper border border-rule rounded-lg px-3 py-2 text-left select-all break-all">{setup.secret}</div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </li>
          <li className="flex gap-3">
            <span className="shrink-0 w-7 h-7 rounded-full bg-ink text-white text-sm font-bold flex items-center justify-center">3</span>
            <p className="text-sm text-text pt-1">{t('أدخل الرمز الظاهر في التطبيق لتأكيد التفعيل.', 'Type the code shown in the app to confirm.')}</p>
          </li>
        </ol>
      )}

      {error && <div className="bg-rose-50 border border-rose-200 text-rose-800 px-4 py-3 rounded-xl mb-5 text-sm" role="alert">{error}</div>}

      <form onSubmit={submit} className="space-y-5">
        <div>
          <label htmlFor="code" className={labelClass}>{t('رمز التحقق', 'Verification code')}</label>
          <input id="code" dir="ltr" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required autoFocus
            placeholder="000000" className={codeClass} value={code}
            onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} />
        </div>
        <button type="submit" disabled={loading || code.length !== 6 || (stage === 'setup' && !setup)}
          className="w-full min-h-12 rounded-xl bg-ink text-white font-semibold text-base shadow-[0_8px_20px_-10px_rgba(84,28,44,0.8)] hover:bg-ink-hover transition-colors duration-200 disabled:opacity-60 disabled:cursor-not-allowed">
          {loading ? t('جار التحقق...', 'Checking...') : stage === 'setup' ? t('تفعيل ودخول', 'Turn on and sign in') : t('تحقق ودخول', 'Verify and sign in')}
        </button>
      </form>

      <div className="mt-8 pt-5 border-t border-dashed border-rule-strong flex flex-wrap items-center justify-between gap-2 text-sm">
        <button type="button" className="inline-flex items-center gap-1 font-medium text-seal-text hover:text-ink min-h-10" onClick={() => onRestart()}>
          <BackIcon className="w-4 h-4" aria-hidden="true" /> {t('الرجوع لتسجيل الدخول', 'Back to sign in')}
        </button>
        {stage === 'verify' && <span className="text-text-muted text-xs">{t('فقدت هاتفك؟ تواصل مع مدير النظام.', 'Lost your phone? Contact the main admin.')}</span>}
      </div>
    </>
  );
};

export default Login;
