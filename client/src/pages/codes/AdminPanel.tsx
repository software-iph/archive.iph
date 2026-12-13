import { useEffect, useState } from 'react';
import axios from 'axios';
import { Users, Building, Layers, Briefcase, ArrowLeft, ArrowRight, ClipboardCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { t, isAr } from '../../i18n';

type Counts = {
  companies: number; levels: number; divisions: number; departments: number;
  types: number; tGroups: number; templates: number;
  users: number; active: number; admins: number; waiting: number;
};

const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
const list = (r: PromiseSettledResult<any>): any[] => (r.status === 'fulfilled' && Array.isArray(r.value.data) ? r.value.data : []);

// Settings overview: every section with its live numbers, so the admin sees the setup at a glance.
const AdminPanel = () => {
  const [c, setC] = useState<Counts | null>(null);

  useEffect(() => {
    const get = (url: string) => axios.get(url, auth());
    Promise.allSettled([
      get('/api/companies'), get('/api/levels'), get('/api/divisions'), get('/api/departments'),
      get('/api/document-types'), get('/api/tgroups'), get('/api/archive/users'), get('/api/code-requests/count'),
    ]).then(([co, le, di, de, ty, tg, us, rq]) => {
      const users = list(us);
      const types = list(ty);
      setC({
        companies: list(co).length, levels: list(le).length, divisions: list(di).length, departments: list(de).length,
        types: types.length, tGroups: list(tg).length, templates: types.filter(x => x.templateFile).length,
        users: users.length, active: users.filter(u => u.isActive).length, admins: users.filter(u => u.role === 'ADMIN').length,
        waiting: rq.status === 'fulfilled' ? rq.value.data?.review ?? 0 : 0,
      });
    });
  }, []);

  const n = (v: number | undefined) => (c ? String(v) : '—');
  const sections = [
    {
      to: '/admin/company-level', icon: Building,
      title: t('الشركة والمستوى', 'Company & Level'),
      text: t('الكيانات التنظيمية الأساسية ومستويات الهيكل التي تبدأ بها الرموز.', 'Core organisational entities and the hierarchy levels every code starts with.'),
      stats: [[n(c?.companies), t('شركة', 'Companies')], [n(c?.levels), t('مستوى', 'Levels')]],
    },
    {
      to: '/admin/department-division', icon: Briefcase,
      title: t('الإدارة والإضافة', 'Department & Additional'),
      text: t('الإضافات والإدارات المرتبطة بها، وهي الجزء الإداري من كل رمز.', 'Divisions (additional) and their departments: the organisational part of each code.'),
      stats: [[n(c?.divisions), t('إضافة', 'Divisions')], [n(c?.departments), t('إدارة', 'Departments')]],
    },
    {
      to: '/admin/document-types', icon: Layers,
      title: t('أنواع المستندات', 'Document Types'),
      text: t('أنواع المستندات ورموزها ومجموعات T، وقالب Word لكل نوع.', 'Document types, their codes and T groups, and the Word template of each type.'),
      stats: [[n(c?.types), t('نوع', 'Types')], [n(c?.tGroups), t('مجموعة T', 'T groups')], [n(c?.templates), t('قالب مخصص', 'Custom templates')]],
    },
    {
      to: '/admin/users', icon: Users,
      title: t('إدارة المستخدمين', 'User management'),
      text: t('الحسابات والأدوار، والإدارات ومستويات T لكل مستخدم، ومجلدات الأرشيف.', 'Accounts and roles, each user’s departments and T levels, and archive folders.'),
      stats: [[n(c?.users), t('مستخدم', 'Users')], [n(c?.active), t('فعال', 'Active')], [n(c?.admins), t('مدير', 'Admins')]],
    },
  ];
  const Arrow = isAr ? ArrowLeft : ArrowRight;

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1 className="page-title">{t('لوحة الإعدادات', 'Administration Dashboard')}</h1>
          <p className="page-lead">{t('كل ما يعتمد عليه مولّد الرموز والأرشيف، بأرقامه الحالية.', 'Everything the code generator and archive are built from, with current numbers.')}</p>
        </div>
      </header>

      {!!c?.waiting && (
        <Link to="/codes/requests"
          className="mb-5 flex items-center gap-3 rounded-xl border border-iph-gold-light bg-iph-gold-cream px-4 py-3 text-sm transition-colors hover:border-seal">
          <ClipboardCheck className="w-5 h-5 text-seal-text shrink-0" aria-hidden="true" />
          <span className="flex-1 font-semibold text-ink">
            {t(`${c.waiting} طلب رمز بانتظار اعتمادك`, `${c.waiting} code request(s) waiting for your approval`)}
          </span>
          <span className="inline-flex items-center gap-1 font-bold text-seal-text">{t('مراجعة', 'Review')}<Arrow className="w-4 h-4" aria-hidden="true" /></span>
        </Link>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
        {sections.map(({ to, icon: Icon, title, text, stats }) => (
          <Link key={to} to={to}
            className="sheet group flex flex-col overflow-hidden transition-[border-color,box-shadow] duration-200 hover:border-iph-gold-base hover:shadow-[0_6px_18px_-8px_rgba(84,28,44,0.28)]">
            <div className="flex items-start gap-4 p-5 sm:p-6">
              <span className="h-11 w-11 shrink-0 rounded-xl bg-iph-gold-cream ring-1 ring-iph-gold-light flex items-center justify-center">
                <Icon className="w-5 h-5 text-seal-text" aria-hidden="true" />
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-lg font-bold text-ink leading-snug">{title}</span>
                <span className="block text-sm text-text-muted mt-1">{text}</span>
              </span>
            </div>
            <div className="mt-auto flex items-center gap-4 border-t border-rule bg-paper/70 px-5 sm:px-6 py-3.5">
              <span className="flex flex-1 flex-wrap gap-x-6 gap-y-1">
                {stats.map(([value, label]) => (
                  <span key={label} className="inline-flex items-baseline gap-1.5">
                    <span className="text-xl font-bold text-ink tabular-nums">{value}</span>
                    <span className="text-xs font-semibold text-text-muted">{label}</span>
                  </span>
                ))}
              </span>
              <span className="inline-flex items-center gap-1 text-sm font-bold text-seal-text group-hover:text-ink transition-colors">
                {t('إدارة', 'Manage')}
                <Arrow className="w-4 h-4" aria-hidden="true" />
              </span>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
};

export default AdminPanel;
