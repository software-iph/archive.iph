import { useState } from 'react';
import axios from 'axios';
import { FileSpreadsheet, Search } from 'lucide-react';
import Modal from './Modal';
import DateInput from './DateInput';
import { API, auth, errorText, inputClass, labelClass, primaryBtn, secondaryBtn, type Folder } from './archiveApi';

type Filters = { q: string; mailType: string; from: string; to: string };

type Props = {
  folder: Folder;
  initial: Filters & { includeSub: boolean };
  onClose: () => void;
};

// Choose what goes into the Excel file. Starts with the filters already used on the page.
const ExportDialog = ({ folder, initial, onClose }: Props) => {
  const [f, setF] = useState({ ...initial, sort: 'desc' as 'desc' | 'asc' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [count, setCount] = useState<number | null>(null);

  const params = () => {
    const p = new URLSearchParams({ folderId: String(folder.id) });
    if (f.includeSub) p.set('recursive', '1');
    if (f.q.trim()) p.set('q', f.q.trim());
    if (f.mailType) p.set('mailType', f.mailType);
    if (f.from) p.set('from', f.from);
    if (f.to) p.set('to', f.to);
    return p;
  };

  // How many records the chosen filters give (shown before downloading).
  const preview = async () => {
    try {
      const p = params(); p.set('limit', '1');
      const res = await axios.get(`${API}/records?${p}`, auth());
      setCount(res.data.total);
    } catch { setCount(null); }
  };

  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => { setF(prev => ({ ...prev, [k]: v })); setCount(null); };

  const download = async () => {
    if (f.from && f.to && f.from > f.to) return setError('تاريخ البداية بعد تاريخ النهاية');
    setBusy(true);
    setError('');
    try {
      const p = params(); p.set('sort', f.sort);
      const res = await axios.get(`${API}/records/export?${p}`, { ...auth(), responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `أرشيف_${folder.name}_${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      onClose();
    } catch (err) {
      setError(await errorText(err, 'تعذر تصدير الملف'));
      setBusy(false);
    }
  };

  return (
    <Modal title="تصدير إلى Excel" onClose={onClose}>
      <div className="space-y-5">
        <div className="bg-iph-gold-cream border border-rule rounded-lg px-4 py-2.5 text-sm">
          المجلد: <b className="text-ink font-serif">{folder.name}</b>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={labelClass} htmlFor="ex-from">من تاريخ</label>
            <DateInput id="ex-from" value={f.from} onChange={v => set('from', v)} />
          </div>
          <div>
            <label className={labelClass} htmlFor="ex-to">إلى تاريخ</label>
            <DateInput id="ex-to" value={f.to} onChange={v => set('to', v)} />
          </div>
          <div>
            <label className={labelClass} htmlFor="ex-type">نوع البريد</label>
            <select id="ex-type" className={inputClass} value={f.mailType} onChange={e => set('mailType', e.target.value)}>
              <option value="">الكل (وارد وصادر)</option>
              <option value="INCOMING">وارد فقط</option>
              <option value="OUTGOING">صادر فقط</option>
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor="ex-sort">الترتيب حسب تاريخ الرسالة</label>
            <select id="ex-sort" className={inputClass} value={f.sort} onChange={e => set('sort', e.target.value as 'asc' | 'desc')}>
              <option value="desc">الأحدث أولا</option>
              <option value="asc">الأقدم أولا</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className={labelClass} htmlFor="ex-q">كلمات البحث (اختياري)</label>
            <div className="relative">
              <Search className="w-4 h-4 absolute right-3 top-3.5 text-text-muted pointer-events-none" aria-hidden="true" />
              <input id="ex-q" className={`${inputClass} pr-9`} value={f.q} onChange={e => set('q', e.target.value)} placeholder="الموضوع، الجهة، الرقم الإشاري، أو كلمة داخل الملف" />
            </div>
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-sm text-text min-h-8">
          <input type="checkbox" className="w-4 h-4 accent-iph-burgundy" checked={f.includeSub} onChange={e => set('includeSub', e.target.checked)} />
          تضمين المجلدات الفرعية
        </label>

        <div className="flex items-center gap-3 text-sm">
          <button type="button" className="text-seal-text hover:text-ink underline underline-offset-4 font-medium min-h-8" onClick={preview}>
            كم سجلا سيتم تصديره؟
          </button>
          {count !== null && <span className="font-semibold text-ink tabular-nums">{count} سجل</span>}
        </div>

        {error && <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg text-sm" role="alert">{error}</div>}

        <div className="flex gap-3 pt-2 border-t border-rule max-sm:[&>button]:flex-1">
          <button type="button" className={primaryBtn} onClick={download} disabled={busy}>
            <FileSpreadsheet className="w-4 h-4" aria-hidden="true" /> {busy ? 'جار التصدير...' : 'تنزيل ملف Excel'}
          </button>
          <button type="button" className={secondaryBtn} onClick={onClose}>إلغاء</button>
        </div>
      </div>
    </Modal>
  );
};

export default ExportDialog;
