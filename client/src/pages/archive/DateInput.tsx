import { useEffect, useRef, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { t, isAr } from '../../i18n';

type Props = {
  value: string; // yyyy-mm-dd or ''
  onChange: (iso: string) => void;
  id?: string;
  required?: boolean;
  ariaLabel?: string;
  className?: string;
};

const toDisplay = (iso: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
};

const toIso = (text: string) => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
};

// Typing digits adds the slashes: 01122026 -> 01/12/2026
const mask = (raw: string) => {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
};

/** Date field that always shows day/month/year, with a calendar button. */
const DateInput = ({ value, onChange, id, required, ariaLabel, className = '' }: Props) => {
  const [text, setText] = useState(toDisplay(value));
  const [invalid, setInvalid] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  // Follow changes from outside (form reset, calendar).
  useEffect(() => {
    if (toIso(text) !== value) { setText(toDisplay(value)); setInvalid(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const handle = (raw: string) => {
    const next = mask(raw);
    setText(next);
    if (next === '') { setInvalid(false); onChange(''); return; }
    const iso = toIso(next);
    setInvalid(next.length === 10 && !iso);
    if (iso) onChange(iso);
    else if (value) onChange('');
  };

  const openCalendar = () => {
    const el = picker.current;
    if (!el) return;
    try { el.showPicker(); } catch { el.click(); }
  };

  return (
    <div className={`relative ${className}`}>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        dir="ltr"
        placeholder={t('يوم/شهر/سنة', 'dd/mm/yyyy')}
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        required={required}
        pattern="\d{2}/\d{2}/\d{4}"
        title={t('اكتب التاريخ بالشكل يوم/شهر/سنة، مثال 01/12/2026', 'Type the date as dd/mm/yyyy, e.g. 01/12/2026')}
        className={`w-full min-h-11 border bg-white py-2 rounded-lg text-[15px] text-text text-left tabular-nums placeholder:text-text-muted/70 transition-colors duration-150 hover:border-seal focus:outline-none focus:ring-2 ${
          // The field is always left-to-right; the calendar button sits on the end side of the page (left in Arabic, right in English).
          isAr ? 'pr-3 pl-11 placeholder:text-right' : 'pl-3 pr-11'
        } ${
          invalid ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-200' : 'border-rule-strong focus:border-ink focus:ring-seal/30'
        }`}
        value={text}
        onChange={e => handle(e.target.value)}
      />
      <button
        type="button"
        onClick={openCalendar}
        className="absolute end-1 top-1/2 -translate-y-1/2 w-9 h-9 inline-flex items-center justify-center rounded-md text-text-muted hover:text-ink hover:bg-iph-gold-cream transition-colors"
        aria-label={t('اختيار من التقويم', 'Pick from calendar')}
        title={t('اختيار من التقويم', 'Pick from calendar')}
      >
        <CalendarDays className="w-4 h-4" />
      </button>
      {/* Hidden native picker used only for the calendar popup */}
      <input
        ref={picker}
        type="date"
        tabIndex={-1}
        aria-hidden="true"
        className="absolute end-0 bottom-0 w-0 h-0 opacity-0 pointer-events-none"
        value={value}
        onChange={e => { onChange(e.target.value); setText(toDisplay(e.target.value)); setInvalid(false); }}
      />
      {invalid && <p className="text-xs text-rose-700 mt-1">{t('تاريخ غير صحيح', 'Invalid date')}</p>}
    </div>
  );
};

export default DateInput;
