import { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { Archive, ArrowDownToLine, ArrowUpFromLine, Paperclip, Table2, BarChart3 } from 'lucide-react';
import DateInput from './DateInput';
import { t, locale } from '../../i18n';
import { API, auth, errorText, inputClass, secondaryBtn, type Folder } from './archiveApi';

// Series colours (validated: lightness, chroma, colour-blind separation, contrast on the sheet).
const IN_COLOR = '#009499';
const OUT_COLOR = '#c85f12';

type Stats = {
  totals: { incoming: number; outgoing: number; records: number; files: number };
  months: { month: string; incoming: number; outgoing: number }[];
  folders: { id: number; name: string; incoming: number; outgoing: number }[];
};

// Month names in the interface language (UTC so the month never shifts with the time zone).
const MONTH_FMT = new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC' });
const MONTH_YEAR_FMT = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' });
const monthLabel = (key: string, withYear = false) => {
  const [y, m] = key.split('-').map(Number);
  return (withYear ? MONTH_YEAR_FMT : MONTH_FMT).format(Date.UTC(y, m - 1, 1));
};
// Comma thousands in both languages (the Libyan Arabic locale would group with a dot, e.g. 1.234).
const fmt = (n: number) => n.toLocaleString('en-GB');

/** Round the axis top to a clean number and give 4 even steps. */
const niceTicks = (max: number) => {
  if (max <= 4) return [0, 1, 2, 3, 4];
  const rough = max / 4;
  const mag = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map(f => f * mag).find(s => s >= rough)!;
  return [0, 1, 2, 3, 4].map(i => Math.round(i * step));
};

const Legend = () => (
  <div className="flex items-center gap-5 text-sm text-text">
    <span className="inline-flex items-center gap-2"><span className="w-3 h-3 rounded-sm" style={{ background: IN_COLOR }} aria-hidden="true" /> {t('وارد', 'Incoming')}</span>
    <span className="inline-flex items-center gap-2"><span className="w-3 h-3 rounded-sm" style={{ background: OUT_COLOR }} aria-hidden="true" /> {t('صادر', 'Outgoing')}</span>
  </div>
);

// One cell of the totals strip: label (with the chart's series colour where it has one) and the count.
const Tile = ({ label, value, icon: Icon, swatch }: { label: string; value: number; icon: typeof Archive; swatch?: string }) => (
  <div className="bg-sheet px-4 sm:px-6 py-4 min-w-0">
    <dt className="text-xs sm:text-sm font-semibold text-text-muted flex items-center gap-2">
      {swatch
        ? <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: swatch }} aria-hidden="true" />
        : <Icon className="w-4 h-4 text-seal-text shrink-0" aria-hidden="true" />}
      <span className="truncate">{label}</span>
    </dt>
    <dd className="text-3xl font-bold text-ink mt-1 tabular-nums leading-tight">{fmt(value)}</dd>
  </div>
);

// ---------- Monthly columns: incoming and outgoing side by side ----------
const MonthlyChart = ({ months }: { months: Stats['months'] }) => {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...months.map(m => Math.max(m.incoming, m.outgoing)));
  const ticks = niceTicks(max);
  const top = ticks[ticks.length - 1];
  const H = 220;

  return (
    <div className="relative">
      {/* Follows the page direction: y axis and oldest month on the reading start side (right in Arabic, left in English) */}
      <div className="flex flex-row-reverse">
        <div className="relative flex-1" style={{ height: H }}>
          {ticks.map(tick => (
            <div key={tick} className="absolute inset-x-0 border-t border-rule" style={{ bottom: `${(tick / top) * H}px` }} aria-hidden="true" />
          ))}
          <div className="absolute inset-0 flex items-end">
            {months.map((m, i) => (
              <div
                key={m.month}
                className={`relative flex-1 h-full flex items-end justify-center gap-[2px] cursor-default rounded-t ${hover === i ? 'bg-iph-gold-cream/70' : ''}`}
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                tabIndex={0}
                aria-label={t(`${monthLabel(m.month, true)}: وارد ${m.incoming}، صادر ${m.outgoing}`, `${monthLabel(m.month, true)}: incoming ${m.incoming}, outgoing ${m.outgoing}`)}
              >
                <div className="w-[min(12px,35%)] rounded-t-[4px]" style={{ height: `${(m.incoming / top) * H}px`, background: IN_COLOR }} />
                <div className="w-[min(12px,35%)] rounded-t-[4px]" style={{ height: `${(m.outgoing / top) * H}px`, background: OUT_COLOR }} />
                {hover === i && (
                  <div className="absolute bottom-full mb-2 left-1/2 -translate-x-1/2 z-10 whitespace-nowrap rounded-lg bg-text text-white text-xs px-3 py-2 shadow-lg pointer-events-none">
                    <div className="font-semibold mb-1">{monthLabel(m.month, true)}</div>
                    <div className="flex items-center gap-2"><span className="w-2 h-2 rounded-sm" style={{ background: IN_COLOR }} /> {t('وارد', 'Incoming')}: <b className="tabular-nums">{m.incoming}</b></div>
                    <div className="flex items-center gap-2"><span className="w-2 h-2 rounded-sm" style={{ background: OUT_COLOR }} /> {t('صادر', 'Outgoing')}: <b className="tabular-nums">{m.outgoing}</b></div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
        {/* y axis on the start side; months run oldest (start) to newest (end) */}
        <div className="relative w-10 shrink-0" style={{ height: H }}>
          {ticks.map(tick => (
            <span key={tick} className="absolute end-2 text-[11px] text-text-muted tabular-nums" style={{ bottom: `${(tick / top) * H}px`, transform: 'translateY(50%)' }}>{fmt(tick)}</span>
          ))}
        </div>
      </div>
      <div className="flex ms-10 mt-2">
        {months.map((m, i) => (
          <div key={m.month} className={`flex-1 min-w-0 text-center text-[11px] text-text-muted whitespace-nowrap ${i % 2 ? 'max-sm:invisible' : ''}`}>{monthLabel(m.month)}</div>
        ))}
      </div>
    </div>
  );
};

// ---------- Per main folder: one horizontal stacked bar each ----------
const FolderChart = ({ folders }: { folders: Stats['folders'] }) => {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...folders.map(f => f.incoming + f.outgoing));
  if (folders.length === 0) return <p className="text-sm text-text-muted py-6 text-center">{t('لا توجد سجلات', 'No records')}</p>;
  return (
    <ul className="space-y-3">
      {folders.map(f => {
        const total = f.incoming + f.outgoing;
        return (
          <li
            key={f.id}
            className="relative grid grid-cols-[minmax(90px,200px)_1fr] items-center gap-3"
            onMouseEnter={() => setHover(f.id)}
            onMouseLeave={() => setHover(null)}
            onFocus={() => setHover(f.id)}
            onBlur={() => setHover(null)}
            tabIndex={0}
            aria-label={t(`${f.name}: وارد ${f.incoming}، صادر ${f.outgoing}`, `${f.name}: incoming ${f.incoming}, outgoing ${f.outgoing}`)}
          >
            <span className="text-sm text-text truncate" title={f.name}>{f.name}</span>
            <div className="flex items-center gap-2 min-w-0">
              {/* Grows from the start side (baseline, square) to a rounded tip at the end */}
              <div className="flex h-5 gap-[2px] rounded-e-[4px] overflow-hidden" style={{ width: `${(total / max) * 85}%`, minWidth: total ? 6 : 0 }}>
                {f.incoming > 0 && <div className="h-full" style={{ flex: f.incoming, background: IN_COLOR }} />}
                {f.outgoing > 0 && <div className="h-full" style={{ flex: f.outgoing, background: OUT_COLOR }} />}
              </div>
              <span className="text-sm font-semibold text-text tabular-nums shrink-0">{fmt(total)}</span>
            </div>
            {hover === f.id && (
              <div className="absolute -top-2 start-0 sm:start-[210px] -translate-y-full z-10 whitespace-nowrap rounded-lg bg-text text-white text-xs px-3 py-2 shadow-lg pointer-events-none">
                <div className="font-semibold mb-1">{f.name}</div>
                <div className="flex items-center gap-2"><span className="w-2 h-2 rounded-sm" style={{ background: IN_COLOR }} /> {t('وارد', 'Incoming')}: <b className="tabular-nums">{f.incoming}</b></div>
                <div className="flex items-center gap-2"><span className="w-2 h-2 rounded-sm" style={{ background: OUT_COLOR }} /> {t('صادر', 'Outgoing')}: <b className="tabular-nums">{f.outgoing}</b></div>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
};

const ArchiveSummary = () => {
  const [folders, setFolders] = useState<Folder[]>([]);
  const [filters, setFilters] = useState({ folderId: '', from: '', to: '' });
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState('');
  const [asTable, setAsTable] = useState(false);

  useEffect(() => {
    axios.get(`${API}/folders`, auth()).then(r => setFolders(r.data)).catch(() => {});
  }, []);

  useEffect(() => {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => { if (v) params.set(k, v); });
    axios.get(`${API}/stats?${params}`, auth())
      .then(r => { setStats(r.data); setError(''); })
      .catch(async err => setError(await errorText(err, t('تعذر تحميل الملخص', 'Could not load the summary'))));
  }, [filters]);

  const roots = useMemo(() => {
    const ids = new Set(folders.map(f => f.id));
    return folders.filter(f => f.parentId === null || !ids.has(f.parentId));
  }, [folders]);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">{t('ملخص الأرشيف', 'Archive summary')}</h1>
          <p className="page-lead">{t('أعداد البريد الوارد والصادر حسب الشهر والمجلد.', 'Incoming and outgoing mail counted by month and folder.')}</p>
        </div>
      </div>

      {/* Filters: one row above the charts */}
      <div className="sheet p-3 sm:p-4 mb-5 sm:mb-6 grid grid-cols-2 md:grid-cols-[1fr_170px_170px_auto] gap-3 items-center">
        <select className={`${inputClass} col-span-2 md:col-span-1`} value={filters.folderId} onChange={e => setFilters({ ...filters, folderId: e.target.value })} aria-label={t('المجلد', 'Folder')}>
          <option value="">{t('كل المجلدات المتاحة لي', 'All my folders')}</option>
          {roots.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
        <DateInput value={filters.from} onChange={v => setFilters({ ...filters, from: v })} ariaLabel={t('من تاريخ', 'From date')} />
        <DateInput value={filters.to} onChange={v => setFilters({ ...filters, to: v })} ariaLabel={t('إلى تاريخ', 'To date')} />
        <button className={`${secondaryBtn} col-span-2 md:col-span-1`} onClick={() => setAsTable(v => !v)} aria-pressed={asTable}>
          {asTable ? <><BarChart3 className="w-4 h-4" aria-hidden="true" /> {t('عرض كرسم', 'Show as chart')}</> : <><Table2 className="w-4 h-4" aria-hidden="true" /> {t('عرض كجدول', 'Show as table')}</>}
        </button>
      </div>

      {error && <div className="mb-4 p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg text-sm" role="alert">{error}</div>}

      {stats && (
        <>
          <dl className="sheet grid grid-cols-2 lg:grid-cols-4 gap-px !bg-rule overflow-hidden mb-5 sm:mb-6">
            <Tile label={t('إجمالي السجلات', 'Total records')} value={stats.totals.records} icon={Archive} />
            <Tile label={t('وارد', 'Incoming')} value={stats.totals.incoming} icon={ArrowDownToLine} swatch={IN_COLOR} />
            <Tile label={t('صادر', 'Outgoing')} value={stats.totals.outgoing} icon={ArrowUpFromLine} swatch={OUT_COLOR} />
            <Tile label={t('الملفات المرفقة', 'Attached files')} value={stats.totals.files} icon={Paperclip} />
          </dl>

          <div className="grid grid-cols-1 xl:grid-cols-[1.4fr_1fr] gap-4 sm:gap-6">
            <section className="sheet p-4 sm:p-5 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                <h2 className="font-serif text-base sm:text-lg font-bold text-ink text-balance">{t('البريد حسب الشهر (آخر 12 شهرا، حسب تاريخ الرسالة)', 'Mail by month (last 12 months, by letter date)')}</h2>
                {!asTable && <Legend />}
              </div>
              {asTable ? (
                <table className="ledger">
                  <thead><tr><th>{t('الشهر', 'Month')}</th><th>{t('وارد', 'Incoming')}</th><th>{t('صادر', 'Outgoing')}</th><th>{t('المجموع', 'Total')}</th></tr></thead>
                  <tbody>
                    {[...stats.months].reverse().map(m => (
                      <tr key={m.month}><td>{monthLabel(m.month, true)}</td><td className="tabular-nums">{m.incoming}</td><td className="tabular-nums">{m.outgoing}</td><td className="tabular-nums font-semibold">{m.incoming + m.outgoing}</td></tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <MonthlyChart months={stats.months} />
              )}
            </section>

            <section className="sheet p-4 sm:p-5 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                <h2 className="font-serif text-base sm:text-lg font-bold text-ink">{t('حسب المجلد الرئيسي', 'By main folder')}</h2>
                {!asTable && <Legend />}
              </div>
              {asTable ? (
                <table className="ledger">
                  <thead><tr><th>{t('المجلد', 'Folder')}</th><th>{t('وارد', 'Incoming')}</th><th>{t('صادر', 'Outgoing')}</th><th>{t('المجموع', 'Total')}</th></tr></thead>
                  <tbody>
                    {stats.folders.length === 0 ? <tr><td colSpan={4} className="text-center text-text-muted">{t('لا توجد سجلات', 'No records')}</td></tr> :
                      stats.folders.map(f => (
                        <tr key={f.id}><td>{f.name}</td><td className="tabular-nums">{f.incoming}</td><td className="tabular-nums">{f.outgoing}</td><td className="tabular-nums font-semibold">{f.incoming + f.outgoing}</td></tr>
                      ))}
                  </tbody>
                </table>
              ) : (
                <FolderChart folders={stats.folders} />
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
};

export default ArchiveSummary;
