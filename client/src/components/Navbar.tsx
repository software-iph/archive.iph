import { useEffect, useRef, useState, type ComponentType } from 'react';
import axios from 'axios';
import { Link, useLocation } from 'react-router-dom';
import {
  Archive, BarChart3, Building2, ChevronDown, ClipboardCheck, FilePlus2, FileText, Hash, History, KeyRound, Languages, Layers,
  LayoutGrid, LogOut, MoreHorizontal, Network, Settings, UserCog, Users, X,
} from 'lucide-react';
import { currentUser, logout } from '../api';
import { isAr, setLang, t } from '../i18n';
import Modal from '../pages/archive/Modal';
import { NotificationBell } from './notifications';
import { API, AUTH_API, auth, errorText, inputClass, labelClass, primaryBtn, secondaryBtn } from '../pages/archive/archiveApi';

type NavLink = { path: string; label: string; short?: string; icon: ComponentType<{ className?: string }>; exact?: boolean; badge?: number };

// Small count next to a link (requests waiting for approval).
const Badge = ({ n }: { n?: number }) => (n ? (
  <span className="min-w-5 h-5 px-1.5 rounded-full bg-iph-gold-base text-iph-burgundy-active text-[11px] font-bold leading-5 text-center tabular-nums"
    aria-label={t(`${n} بانتظار الاعتماد`, `${n} waiting for approval`)}>{n}</span>
) : null);
type Section = { key: string; label: string; icon: ComponentType<{ className?: string }>; base: string; home: string; links: NavLink[] };

const Navbar = () => {
  const location = useLocation();
  const user = currentUser();
  const isAdmin = user?.role === 'ADMIN';
  const canCode = !!user?.canCode || isAdmin;
  const docControl = !!user?.documentControl || isAdmin;
  const [isOwner, setIsOwner] = useState(isAdmin);
  const [pwOpen, setPwOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  // Requests waiting: for the approver, those to decide; for others, their own still open.
  const [waiting, setWaiting] = useState(0);

  useEffect(() => {
    // Users and the archive log are only for the main admin and folder owners.
    axios.get(`${API}/me`, auth()).then(r => setIsOwner(!!r.data.isOwner)).catch(() => {});
    // Departments may have changed since sign-in: refresh access to the coding system.
    axios.get('/api/users/me', auth()).then(r => {
      const fresh = !!r.data?.canCode;
      const dc = !!r.data?.documentControl;
      const stored = currentUser();
      if (stored && (stored.canCode !== fresh || !!stored.documentControl !== dc)) {
        localStorage.setItem('user', JSON.stringify({ ...stored, canCode: fresh, documentControl: dc }));
        window.location.reload();
      }
    }).catch(() => {});
  }, []);

  // Close menus when the page changes.
  useEffect(() => { setMenuOpen(false); setMoreOpen(false); }, [location.pathname]);
  useEffect(() => {
    if (!canCode && !docControl) return;
    const load = () => axios.get('/api/code-requests/count', auth()).then(r => setWaiting(r.data.action)).catch(() => {});
    load();
    window.addEventListener('code-requests-changed', load);
    return () => window.removeEventListener('code-requests-changed', load);
  }, [location.pathname]);

  const sections: Section[] = [
    ...(canCode || docControl ? [{
      key: 'codes', label: t('الرقم المرجعي', 'Reference number'), icon: Hash, base: '/codes', home: canCode ? '/codes' : '/codes/requests',
      links: [
        ...(canCode ? [
          { path: '/codes', label: t('المستندات', 'Documents'), icon: FileText, exact: true },
          { path: '/codes/new', label: t('إنشاء رمز', 'Generate code'), short: t('رمز جديد', 'New code'), icon: FilePlus2 },
        ] : []),
        { path: '/codes/requests', label: t('مسار الاعتماد', 'Workflow'), short: t('الاعتماد', 'Workflow'), icon: ClipboardCheck, badge: waiting },
      ],
    }] : []),
    {
      key: 'archive', label: t('الأرشيف', 'Archive'), icon: Archive, base: '/archive', home: '/archive',
      links: [
        { path: '/archive', label: t('البريد', 'Mail'), short: t('الأرشيف', 'Archive'), icon: Archive, exact: true },
        { path: '/archive/summary', label: t('الملخص', 'Summary'), icon: BarChart3 },
        ...(isOwner ? [
          ...(isAdmin ? [] : [{ path: '/archive/users', label: t('المستخدمون', 'Users'), icon: Users }]),
          { path: '/archive/log', label: t('سجل العمليات', 'Activity log'), short: t('السجل', 'Log'), icon: History },
        ] : []),
      ],
    },
    ...(isAdmin ? [{
      key: 'admin', label: t('الإعدادات', 'Settings'), icon: Settings, base: '/admin', home: '/admin',
      links: [
        { path: '/admin', label: t('نظرة عامة', 'Overview'), icon: LayoutGrid, exact: true },
        { path: '/admin/company-level', label: t('الشركات والمستويات', 'Companies & levels'), icon: Building2 },
        { path: '/admin/department-division', label: t('الإدارات والإضافات', 'Departments'), icon: Network },
        { path: '/admin/document-types', label: t('أنواع المستندات', 'Document types'), icon: Layers },
        { path: '/admin/users', label: t('إدارة المستخدمين', 'User management'), icon: UserCog },
      ],
    }] : []),
  ];

  const path = location.pathname;
  const isActive = (l: NavLink) => (l.exact ? path === l.path : path === l.path || path.startsWith(l.path + '/'));
  const current = sections.find(s => path === s.base || path.startsWith(s.base + '/')) || sections[0];

  // Phone bottom bar: the most used pages, the rest are under "More".
  const primary: NavLink[] = canCode
    ? [sections[0].links[0], sections[0].links[1], sections.find(s => s.key === 'archive')!.links[0]]
    : docControl
      ? [sections[0].links[0], ...sections.find(s => s.key === 'archive')!.links.slice(0, 2)]
      : sections.find(s => s.key === 'archive')!.links.slice(0, 3);
  const primaryPaths = new Set(primary.map(l => l.path));
  const moreActive = !primary.some(isActive);

  const displayName = user?.name || user?.email || '';
  const initials = displayName.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map(p => p[0]?.toUpperCase()).join('') || '؟';
  const canChangePassword = user?.via !== 'microsoft';

  return (
    <>
      <header className="fixed top-0 inset-x-0 z-50 ruled-ink text-white shadow-[0_8px_24px_-16px_rgba(48,10,21,0.9)] pt-[env(safe-area-inset-top)]">
        <div className="max-w-[1400px] mx-auto px-3 sm:px-6">
          {/* Row 1: brand, sections, account */}
          <div className="flex items-center justify-between h-14 md:h-16 gap-3">
            <Link to={current?.home || '/'} className="flex items-center gap-2.5 md:gap-3 min-w-0 rounded-lg">
              <span className="bg-sheet rounded-xl p-1 flex items-center justify-center h-10 w-10 md:h-11 md:w-11 ring-1 ring-iph-gold-base/60 shrink-0 shadow-md">
                <img src="/logo.png" alt="IPH" className="h-full w-full object-contain" />
              </span>
              <span className="flex flex-col leading-tight min-w-0">
                <span className="font-serif text-[15px] md:text-[17px] font-bold text-white truncate">{t('نظام IPH', 'IPH System')}</span>
                <span className="text-[11px] text-iph-gold-light/90 truncate">{t('الترميز والأرشيف', 'Coding & Archive')}</span>
              </span>
            </Link>

            {/* Section switcher (tablet and up) */}
            {sections.length > 1 && (
              <nav className="hidden md:flex items-center p-1 rounded-xl bg-black/20 ring-1 ring-white/10" aria-label={t('الأقسام', 'Sections')}>
                {sections.map(s => {
                  const Icon = s.icon;
                  const active = s.key === current?.key;
                  return (
                    <Link
                      key={s.key}
                      to={s.home}
                      aria-current={active ? 'page' : undefined}
                      className={`flex items-center gap-2 h-9 px-3.5 lg:px-4 rounded-lg text-sm font-semibold transition-colors duration-200 ${
                        active ? 'bg-iph-gold-base text-iph-burgundy-active shadow-sm' : 'text-iph-gold-light hover:text-white hover:bg-white/10'
                      }`}
                    >
                      <Icon className="w-4 h-4" aria-hidden="true" />
                      {s.label}
                    </Link>
                  );
                })}
              </nav>
            )}

            <div className="flex items-center gap-1 md:gap-2">
              <NotificationBell />
              <button
                onClick={() => setLang(isAr ? 'en' : 'ar')}
                className="h-10 px-2.5 md:px-3 inline-flex items-center gap-1.5 rounded-lg text-sm font-semibold text-iph-gold-light hover:text-white hover:bg-white/10 transition-colors"
                title={t('Switch to English', 'التبديل إلى العربية')}
                aria-label={t('Switch to English', 'التبديل إلى العربية')}
              >
                <Languages className="w-[18px] h-[18px]" aria-hidden="true" />
                <span lang={isAr ? 'en' : 'ar'}>{isAr ? 'EN' : 'ع'}</span>
              </button>

              {/* Account menu (tablet and up) */}
              <div className="relative hidden md:block">
                <AccountButton initials={initials} name={displayName} open={menuOpen} onToggle={() => setMenuOpen(v => !v)} />
                {menuOpen && (
                  <AccountMenu
                    onClose={() => setMenuOpen(false)}
                    name={user?.name || ''}
                    email={user?.email || ''}
                    role={isAdmin ? t('مدير النظام', 'Main admin') : isOwner ? t('مالك مجلد', 'Folder owner') : t('مستخدم', 'User')}
                    onPassword={canChangePassword ? () => { setMenuOpen(false); setPwOpen(true); } : undefined}
                  />
                )}
              </div>
              <button onClick={logout} className="md:hidden h-10 w-10 inline-flex items-center justify-center rounded-lg text-iph-gold-light hover:text-white hover:bg-white/10" title={t('تسجيل الخروج', 'Sign out')} aria-label={t('تسجيل الخروج', 'Sign out')}>
                <LogOut className="w-5 h-5 rtl:-scale-x-100" />
              </button>
            </div>
          </div>
        </div>

        {/* Row 2: pages of the current section (tablet and up) */}
        {current && (
          <div className="hidden md:block border-t border-white/10 bg-black/15">
            <nav className="max-w-[1400px] mx-auto px-3 sm:px-6 flex items-center gap-1 h-11 overflow-x-auto" aria-label={current.label}>
              {current.links.map(l => {
                const Icon = l.icon;
                const active = isActive(l);
                return (
                  <Link
                    key={l.path}
                    to={l.path}
                    aria-current={active ? 'page' : undefined}
                    className={`relative shrink-0 flex items-center gap-2 h-11 px-3 text-[13.5px] font-medium transition-colors duration-200 ${
                      active ? 'text-white' : 'text-iph-gold-light/85 hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4" aria-hidden="true" />
                    {l.label}
                    <Badge n={l.badge} />
                    {active && <span className="absolute inset-x-2 bottom-0 h-[3px] rounded-t-full bg-iph-gold-base" aria-hidden="true" />}
                  </Link>
                );
              })}
            </nav>
          </div>
        )}
        <div className="gold-rule" aria-hidden="true" />
        {pwOpen && <ChangePassword onClose={() => setPwOpen(false)} />}
      </header>

      {/* Phones: main pages at the bottom, within thumb reach */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-50 bg-sheet/95 backdrop-blur border-t border-rule-strong shadow-[0_-8px_24px_-18px_rgba(48,10,21,0.55)] pb-[env(safe-area-inset-bottom)]"
        aria-label={t('التنقل', 'Navigation')}
      >
        <div className="grid" style={{ gridTemplateColumns: `repeat(${primary.length + 1}, minmax(0, 1fr))` }}>
          {primary.map(l => {
            const Icon = l.icon;
            const active = isActive(l);
            const isNew = l.path === '/codes/new';
            return (
              <Link
                key={l.path}
                to={l.path}
                aria-current={active ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center gap-1 h-16 text-[11.5px] font-semibold transition-colors ${
                  active ? 'text-ink' : 'text-text-muted active:bg-iph-gold-cream'
                }`}
              >
                {isNew ? (
                  <span className={`flex items-center justify-center w-11 h-11 -mt-5 rounded-2xl shadow-[0_8px_18px_-8px_rgba(84,28,44,0.8)] ring-4 ring-sheet ${active ? 'bg-iph-gold-base text-iph-burgundy-active' : 'bg-ink text-white'}`}>
                    <Icon className="w-5 h-5" aria-hidden="true" />
                  </span>
                ) : (
                  <span className={`flex items-center justify-center w-12 h-7 rounded-full transition-colors ${active ? 'bg-iph-gold-cream ring-1 ring-iph-gold-light' : ''}`}>
                    <Icon className="w-5 h-5" aria-hidden="true" />
                  </span>
                )}
                <span className="truncate max-w-full px-1">{l.short || l.label}</span>
              </Link>
            );
          })}
          <button
            onClick={() => setMoreOpen(true)}
            aria-expanded={moreOpen}
            className={`flex flex-col items-center justify-center gap-1 h-16 text-[11.5px] font-semibold transition-colors ${moreActive ? 'text-ink' : 'text-text-muted'}`}
          >
            <span className={`relative flex items-center justify-center w-12 h-7 rounded-full ${moreActive ? 'bg-iph-gold-cream ring-1 ring-iph-gold-light' : ''}`}>
              <MoreHorizontal className="w-5 h-5" aria-hidden="true" />
              {waiting > 0 && <span className="absolute top-0 end-2 w-2.5 h-2.5 rounded-full bg-iph-gold-base ring-2 ring-sheet" aria-hidden="true" />}
            </span>
            {t('المزيد', 'More')}
          </button>
        </div>
      </nav>

      {moreOpen && (
        <MoreSheet
          sections={sections}
          hide={primaryPaths}
          isActive={isActive}
          name={displayName}
          email={user?.email || ''}
          initials={initials}
          onPassword={canChangePassword ? () => { setMoreOpen(false); setPwOpen(true); } : undefined}
          onClose={() => setMoreOpen(false)}
        />
      )}
    </>
  );
};

const AccountButton = ({ initials, name, open, onToggle }: { initials: string; name: string; open: boolean; onToggle: () => void }) => (
  <button
    onClick={onToggle}
    aria-expanded={open}
    aria-haspopup="menu"
    className="flex items-center gap-2 h-10 ps-1 pe-2 rounded-xl hover:bg-white/10 transition-colors"
  >
    <span className="h-8 w-8 rounded-full bg-iph-gold-base text-iph-burgundy-active text-xs font-bold flex items-center justify-center" aria-hidden="true">{initials}</span>
    <span className="hidden xl:block text-sm text-iph-gold-light max-w-[11rem] truncate">{name}</span>
    <ChevronDown className={`w-4 h-4 text-iph-gold-light transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
    <span className="sr-only">{t('قائمة الحساب', 'Account menu')}</span>
  </button>
);

const AccountMenu = ({ name, email, role, onPassword, onClose }: { name: string; email: string; role: string; onPassword?: () => void; onClose: () => void }) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const away = (e: MouseEvent) => { if (ref.current && !ref.current.parentElement?.contains(e.target as Node)) onClose(); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [onClose]);
  const item = 'w-full flex items-center gap-3 px-3 h-11 rounded-lg text-sm font-medium text-text hover:bg-iph-gold-cream hover:text-ink transition-colors';
  return (
    <div ref={ref} role="menu" className="absolute end-0 top-full mt-2 w-72 rounded-2xl bg-sheet text-text border border-rule-strong shadow-[0_24px_48px_-20px_rgba(48,10,21,0.55)] p-2 fade-in">
      <div className="px-3 py-3 border-b border-rule mb-1">
        <p className="font-semibold text-ink truncate">{name || email}</p>
        <p className="text-xs text-text-muted truncate" dir="ltr">{email}</p>
        <span className="inline-block mt-2 text-[11px] font-semibold text-seal-text bg-iph-gold-cream border border-rule rounded-full px-2 py-0.5">{role}</span>
      </div>
      {onPassword && (
        <button role="menuitem" onClick={onPassword} className={item}>
          <KeyRound className="w-4 h-4 text-text-muted" aria-hidden="true" />{t('تغيير كلمة المرور', 'Change password')}
        </button>
      )}
      <button role="menuitem" onClick={() => setLang(isAr ? 'en' : 'ar')} className={item}>
        <Languages className="w-4 h-4 text-text-muted" aria-hidden="true" />{t('English', 'العربية')}
      </button>
      <button role="menuitem" onClick={logout} className={`${item} hover:!bg-rose-50 hover:!text-rose-700`}>
        <LogOut className="w-4 h-4 text-text-muted rtl:-scale-x-100" aria-hidden="true" />{t('تسجيل الخروج', 'Sign out')}
      </button>
    </div>
  );
};

type MoreProps = {
  sections: Section[];
  hide: Set<string>;
  isActive: (l: NavLink) => boolean;
  name: string;
  email: string;
  initials: string;
  onPassword?: () => void;
  onClose: () => void;
};

// Phone sheet with every page that is not in the bottom bar, plus account actions.
const MoreSheet = ({ sections, hide, isActive, name, email, initials, onPassword, onClose }: MoreProps) => {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', esc);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', esc); document.body.style.overflow = prev; };
  }, [onClose]);
  const row = 'flex items-center gap-3 px-3 min-h-12 rounded-xl text-[15px] font-medium transition-colors';
  return (
    <div className="md:hidden fixed inset-0 z-[60] bg-iph-burgundy-active/40 backdrop-blur-sm flex items-end" onClick={onClose} role="dialog" aria-modal="true" aria-label={t('المزيد', 'More')}>
      <div className="w-full max-h-[85vh] overflow-y-auto bg-sheet rounded-t-3xl shadow-2xl pb-[calc(1rem+env(safe-area-inset-bottom))] fade-in" onClick={e => e.stopPropagation()}>
        <div className="sticky top-0 bg-sheet/95 backdrop-blur px-5 pt-3 pb-3 border-b border-rule">
          <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-rule-strong" aria-hidden="true" />
          <div className="flex items-center gap-3">
            <span className="h-10 w-10 rounded-full bg-ink text-iph-gold-base text-sm font-bold flex items-center justify-center" aria-hidden="true">{initials}</span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-ink truncate">{name}</p>
              <p className="text-xs text-text-muted truncate" dir="ltr">{email}</p>
            </div>
            <button onClick={onClose} className="h-10 w-10 inline-flex items-center justify-center rounded-lg text-text-muted hover:bg-iph-gold-cream" aria-label={t('إغلاق', 'Close')}>
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
        <div className="px-3 pt-2">
          {sections.map(s => {
            const links = s.links.filter(l => !hide.has(l.path));
            if (!links.length) return null;
            return (
              <div key={s.key} className="py-2">
                <p className="px-3 pb-1 text-xs font-semibold text-seal-text">{s.label}</p>
                {links.map(l => {
                  const Icon = l.icon;
                  const active = isActive(l);
                  return (
                    <Link key={l.path} to={l.path} aria-current={active ? 'page' : undefined}
                      className={`${row} ${active ? 'bg-iph-gold-cream text-ink ring-1 ring-inset ring-iph-gold-light' : 'text-text hover:bg-paper'}`}>
                      <Icon className="w-5 h-5 text-seal-text" aria-hidden="true" />{l.label}
                      <span className="ms-auto"><Badge n={l.badge} /></span>
                    </Link>
                  );
                })}
              </div>
            );
          })}
          <div className="py-2 border-t border-rule mt-1">
            <button onClick={() => setLang(isAr ? 'en' : 'ar')} className={`${row} w-full text-text hover:bg-paper`}>
              <Languages className="w-5 h-5 text-seal-text" aria-hidden="true" />{t('English', 'العربية')}
            </button>
            {onPassword && (
              <button onClick={onPassword} className={`${row} w-full text-text hover:bg-paper`}>
                <KeyRound className="w-5 h-5 text-seal-text" aria-hidden="true" />{t('تغيير كلمة المرور', 'Change password')}
              </button>
            )}
            <button onClick={logout} className={`${row} w-full text-rose-700 hover:bg-rose-50`}>
              <LogOut className="w-5 h-5 rtl:-scale-x-100" aria-hidden="true" />{t('تسجيل الخروج', 'Sign out')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

const ChangePassword = ({ onClose }: { onClose: () => void }) => {
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.newPassword !== form.confirm) return setMsg({ ok: false, text: t('كلمتا المرور غير متطابقتين', 'The two passwords do not match') });
    try {
      const res = await axios.put(`${AUTH_API}/password`, { currentPassword: form.currentPassword, newPassword: form.newPassword }, auth());
      // Other devices are signed out; this browser keeps working with the new session.
      if (res.data?.token) localStorage.setItem('token', res.data.token);
      setMsg({ ok: true, text: t('تم تغيير كلمة المرور، وتم تسجيل الخروج من الأجهزة الأخرى', 'Password changed. Other devices were signed out.') });
      setForm({ currentPassword: '', newPassword: '', confirm: '' });
    } catch (err) {
      setMsg({ ok: false, text: await errorText(err, t('تعذر تغيير كلمة المرور', 'Could not change the password')) });
    }
  };

  return (
    <Modal title={t('تغيير كلمة المرور', 'Change password')} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4 text-text">
        <div>
          <label className={labelClass} htmlFor="cur">{t('كلمة المرور الحالية', 'Current password')}</label>
          <input id="cur" type="password" dir="ltr" className={inputClass} required value={form.currentPassword} onChange={e => setForm({ ...form, currentPassword: e.target.value })} />
        </div>
        <div>
          <label className={labelClass} htmlFor="new">{t('كلمة المرور الجديدة', 'New password')}</label>
          <input id="new" type="password" dir="ltr" minLength={6} autoComplete="new-password" className={inputClass} required value={form.newPassword} onChange={e => setForm({ ...form, newPassword: e.target.value })} />
        </div>
        <div>
          <label className={labelClass} htmlFor="conf">{t('تأكيد كلمة المرور الجديدة', 'Confirm new password')}</label>
          <input id="conf" type="password" dir="ltr" minLength={6} autoComplete="new-password" className={inputClass} required value={form.confirm} onChange={e => setForm({ ...form, confirm: e.target.value })} />
        </div>
        {msg && <div className={`p-3 rounded-lg text-sm border ${msg.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-rose-50 border-rose-200 text-rose-700'}`}>{msg.text}</div>}
        <div className="flex gap-3 max-sm:[&>button]:flex-1">
          <button type="submit" className={primaryBtn}>{t('حفظ', 'Save')}</button>
          <button type="button" className={secondaryBtn} onClick={onClose}>{t('إغلاق', 'Close')}</button>
        </div>
      </form>
    </Modal>
  );
};

export default Navbar;
