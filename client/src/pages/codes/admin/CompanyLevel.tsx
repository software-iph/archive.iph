import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { apiError } from '../../../api';
import { t } from '../../../i18n';
import { Building, Layers, PlusCircle, Trash2, Pencil, Check, X } from 'lucide-react';

const CompanyLevel = () => {
  const [data, setData] = useState<any>({ companies: [], levels: [] });
  const [loading, setLoading] = useState(true);

  const [newCompany, setNewCompany] = useState({ name: '', shortcut: '' });
  const [newLevel, setNewLevel] = useState({ name: '', value: '' });

  const [editing, setEditing] = useState<any>(null);

  const fetchData = async () => {
    try {
      const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
      const [comps, lvls] = await Promise.all([
        axios.get(`/api/companies`, { headers }).catch(()=>({data:[]})),
        axios.get(`/api/levels`, { headers }).catch(()=>({data:[]}))
      ]);
      setData({ companies: comps.data, levels: lvls.data });
    } finally { setLoading(false); }
  };

  useEffect(() => { fetchData(); }, []);
  const getAuthHeaders = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });

  const handleCreate = async (e: React.FormEvent, endpoint: string, payload: any, resetCb: () => void) => {
    e.preventDefault();
    try {
      await axios.post(`/api/${endpoint}`, payload, getAuthHeaders());
      resetCb();
      fetchData();
    } catch (err) { alert(apiError(err, t('تعذّرت الإضافة.', 'Failed to create item.'))); }
  };

  const handleDelete = async (endpoint: string, id: number) => {
    if (!window.confirm(t('هل أنت متأكد من حذف هذا العنصر؟ قد يتعذّر الحذف إذا كان مستخدماً حالياً.', 'Are you sure you want to delete this item? This may fail if it is currently in use.'))) return;
    try {
      await axios.delete(`/api/${endpoint}/${id}`, getAuthHeaders());
      fetchData();
    } catch (err) {
      alert(apiError(err, t('تعذّر الحذف. قد يكون العنصر مرتبطاً بسجلات قائمة.', 'Failed to delete. The item might be tied to existing records.')));
    }
  };

  const handleUpdate = async (endpoint: string, payload: any) => {
    try {
      await axios.put(`/api/${endpoint}/${editing.id}`, payload, getAuthHeaders());
      setEditing(null);
      fetchData();
    } catch (err) { alert(apiError(err, t('تعذّر التحديث.', 'Failed to update item.'))); }
  };

  if (loading) return <div className="text-center py-16 text-slate-500">{t('جارٍ التحميل...', 'Loading...')}</div>;

  return (
    <div className="page space-y-8">
      <header className="page-head !mb-0">
        <div>
          <h1 className="page-title">{t('إعدادات الشركة والمستوى', 'Company & Level Configuration')}</h1>
        </div>
      </header>

      <div className="grid grid-cols-2 gap-4 sm:gap-5">
        <div className="sheet p-5 flex items-center gap-4">
          <div className="p-3 rounded-xl bg-iph-gold-cream ring-1 ring-iph-gold-light text-seal-text"><Building className="w-6 h-6" aria-hidden="true" /></div>
          <div><p className="text-sm font-medium text-slate-500">{t('الشركات', 'Companies')}</p><p className="text-3xl font-bold text-ink tabular-nums leading-tight">{data.companies.length}</p></div>
        </div>
        <div className="sheet p-5 flex items-center gap-4">
          <div className="p-3 rounded-xl bg-iph-gold-cream ring-1 ring-iph-gold-light text-seal-text"><Layers className="w-6 h-6" aria-hidden="true" /></div>
          <div><p className="text-sm font-medium text-slate-500">{t('المستويات', 'Levels')}</p><p className="text-3xl font-bold text-ink tabular-nums leading-tight">{data.levels.length}</p></div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        
        {/* --- LEVELS --- */}
        <div className="sheet p-5 sm:p-6">
          <h2 className="section-title mb-4">{t('المستويات', 'Levels')}</h2>
          <form onSubmit={e => handleCreate(e, 'levels', { ...newLevel, value: Number(newLevel.value) }, () => setNewLevel({name:'',value:''}))} className="flex flex-col sm:flex-row gap-3 mb-5">
            <input type="text" placeholder={t('الاسم (مثال: قانوني)', 'Name (e.g. Legal)')} className="field flex-1" required value={newLevel.name} onChange={e => setNewLevel({...newLevel, name: e.target.value})} />
            <input type="number" placeholder={t('القيمة (مثال: 1)', 'Value (e.g. 1)')} className="field w-full sm:w-24" required value={newLevel.value} onChange={e => setNewLevel({...newLevel, value: e.target.value})} />
            <button type="submit" className="btn btn-primary !px-3 shrink-0" aria-label={t('إضافة', 'Add')} title={t('إضافة', 'Add')}><PlusCircle className="w-5 h-5" aria-hidden="true"/></button>
          </form>
          <ul className="space-y-2 text-sm text-slate-600 max-h-[28rem] overflow-y-auto pe-1">
            {data.levels.map((l: any) => (
              <li key={l.id} className="p-3 bg-white border border-rule rounded-xl flex justify-between items-center gap-3 group hover:border-iph-gold-base transition-colors">
                {editing?.type === 'level' && editing.id === l.id ? (
                  <div className="flex gap-2 flex-1 me-2">
                    <input className="field field-sm w-full" value={editing.name} onChange={e => setEditing({...editing, name: e.target.value})} />
                    <input type="number" className="field field-sm w-16" value={editing.value} onChange={e => setEditing({...editing, value: Number(e.target.value)})} />
                  </div>
                ) : (
                  <span>L{l.value} - {l.name}</span>
                )}
                <div className="flex gap-1 reveal shrink-0">
                  {editing?.type === 'level' && editing.id === l.id ? (
                    <>
                      <button onClick={() => handleUpdate('levels', { name: editing.name, value: editing.value })} className="icon-btn icon-btn-ok" aria-label={t('حفظ', 'Save')} title={t('حفظ', 'Save')}><Check className="w-4 h-4"/></button>
                      <button onClick={() => setEditing(null)} className="icon-btn" aria-label={t('إلغاء', 'Cancel')} title={t('إلغاء', 'Cancel')}><X className="w-4 h-4"/></button>
                    </>
                  ) : (
                    <>
                      <button onClick={() => setEditing({ type: 'level', ...l })} className="icon-btn" aria-label={t('تعديل', 'Edit')} title={t('تعديل', 'Edit')}><Pencil className="w-4 h-4"/></button>
                      <button onClick={() => handleDelete('levels', l.id)} className="icon-btn icon-btn-danger" aria-label={t('حذف', 'Delete')} title={t('حذف', 'Delete')}><Trash2 className="w-4 h-4"/></button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>

        {/* --- COMPANIES --- */}
        <div className="sheet p-5 sm:p-6">
          <h2 className="section-title mb-4">{t('الشركات', 'Companies')}</h2>
          <form onSubmit={e => handleCreate(e, 'companies', newCompany, () => setNewCompany({name:'',shortcut:''}))} className="flex flex-col sm:flex-row gap-3 mb-5">
            <input type="text" placeholder={t('اسم الشركة', 'Company Name')} className="field flex-1" required value={newCompany.name} onChange={e => setNewCompany({...newCompany, name: e.target.value})} />
            <input type="text" placeholder={t('الاختصار (مثال: IPH)', 'Shortcut (e.g. IPH)')} className="field w-full sm:w-32" required value={newCompany.shortcut} onChange={e => setNewCompany({...newCompany, shortcut: e.target.value})} />
            <button type="submit" className="btn btn-primary !px-3 shrink-0" aria-label={t('إضافة', 'Add')} title={t('إضافة', 'Add')}><PlusCircle className="w-5 h-5" aria-hidden="true"/></button>
          </form>
          <ul className="space-y-2 text-sm text-slate-600 max-h-[28rem] overflow-y-auto pe-1">
            {data.companies.map((c: any) => (
              <li key={c.id} className="p-3 bg-white border border-rule rounded-xl flex justify-between items-center gap-3 group hover:border-iph-gold-base transition-colors">
                {editing?.type === 'company' && editing.id === c.id ? (
                  <div className="flex gap-2 flex-1 me-2">
                    <input className="field field-sm w-full" value={editing.name} onChange={e => setEditing({...editing, name: e.target.value})} />
                    <input className="field field-sm w-24" value={editing.shortcut} onChange={e => setEditing({...editing, shortcut: e.target.value})} />
                  </div>
                ) : (
                  <span>{c.name} - {c.shortcut}</span>
                )}
                <div className="flex gap-1 reveal shrink-0">
                  {editing?.type === 'company' && editing.id === c.id ? (
                    <>
                      <button onClick={() => handleUpdate('companies', { name: editing.name, shortcut: editing.shortcut })} className="icon-btn icon-btn-ok" aria-label={t('حفظ', 'Save')} title={t('حفظ', 'Save')}><Check className="w-4 h-4"/></button>
                      <button onClick={() => setEditing(null)} className="icon-btn" aria-label={t('إلغاء', 'Cancel')} title={t('إلغاء', 'Cancel')}><X className="w-4 h-4"/></button>
                    </>
                  ) : (
                    <>
                      <button onClick={() => setEditing({ type: 'company', ...c })} className="icon-btn" aria-label={t('تعديل', 'Edit')} title={t('تعديل', 'Edit')}><Pencil className="w-4 h-4"/></button>
                      <button onClick={() => handleDelete('companies', c.id)} className="icon-btn icon-btn-danger" aria-label={t('حذف', 'Delete')} title={t('حذف', 'Delete')}><Trash2 className="w-4 h-4"/></button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
};

export default CompanyLevel;
