import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { apiError } from '../../../api';
import { t } from '../../../i18n';
import { Building, Briefcase, PlusCircle, Trash2, Pencil, Check, X } from 'lucide-react';
import SearchableSelect from '../../../components/SearchableSelect';

const DepartmentDivision = () => {
  const [data, setData] = useState<any>({ companies: [], divisions: [], levels: [], departments: [] });
  const [loading, setLoading] = useState(true);

  const [newDivision, setNewDivision] = useState({ name: '', shortcut: '', companyId: '' });
  const [newDepartment, setNewDepartment] = useState({ name: '', shortcut: '', divisionId: '', levelId: '' });

  const [divisionSearch, setDivisionSearch] = useState('');
  const [departmentSearch, setDepartmentSearch] = useState('');

  const [editing, setEditing] = useState<any>(null);

  const fetchData = async () => {
    try {
      const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
      const [comps, divs, lvls, depts] = await Promise.all([
        axios.get(`/api/companies`, { headers }).catch(()=>({data:[]})),
        axios.get(`/api/divisions`, { headers }).catch(()=>({data:[]})),
        axios.get(`/api/levels`, { headers }).catch(()=>({data:[]})),
        axios.get(`/api/departments`, { headers }).catch(()=>({data:[]}))
      ]);
      setData({ companies: comps.data, divisions: divs.data, levels: lvls.data, departments: depts.data });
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
          <h1 className="page-title">{t('إعدادات الإدارات والإضافات', 'Department & Additional Configuration')}</h1>
        </div>
      </header>

      <div className="grid grid-cols-2 gap-4 sm:gap-5">
        <div className="sheet p-5 flex items-center gap-4">
          <div className="p-3 rounded-xl bg-iph-gold-cream ring-1 ring-iph-gold-light text-seal-text"><Building className="w-6 h-6" aria-hidden="true" /></div>
          <div><p className="text-sm font-medium text-slate-500">{t('الإدارات', 'Departments')}</p><p className="text-3xl font-bold text-ink tabular-nums leading-tight">{data.departments.length}</p></div>
        </div>
        <div className="sheet p-5 flex items-center gap-4">
          <div className="p-3 rounded-xl bg-iph-gold-cream ring-1 ring-iph-gold-light text-seal-text"><Briefcase className="w-6 h-6" aria-hidden="true" /></div>
          <div><p className="text-sm font-medium text-slate-500">{t('الإضافات', 'Additionals')}</p><p className="text-3xl font-bold text-ink tabular-nums leading-tight">{data.divisions.length}</p></div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        
        {/* --- DIVISIONS (Additional) --- */}
        <div className="sheet p-5 sm:p-6">
          <h2 className="section-title mb-4">{t('الإضافات', 'Additional')}</h2>
          <form onSubmit={e => handleCreate(e, 'divisions', { ...newDivision, companyId: Number(newDivision.companyId) }, () => setNewDivision({name:'',shortcut:'',companyId:''}))} className="space-y-3 mb-5">
            <div className="flex flex-col sm:flex-row gap-3">
              <input type="text" placeholder={t('اسم الإضافة', 'Additional Name')} className="field flex-1" required value={newDivision.name} onChange={e => setNewDivision({...newDivision, name: e.target.value})} />
              <input type="text" placeholder={t('الاختصار', 'Shortcut')} className="field w-full sm:w-32" required value={newDivision.shortcut} onChange={e => setNewDivision({...newDivision, shortcut: e.target.value})} />
            </div>
            <div className="flex flex-col sm:flex-row gap-3">
              <SearchableSelect
                className="flex-1"
                placeholder={t('اختر الشركة...', 'Select Company...')}
                value={newDivision.companyId}
                onChange={val => setNewDivision({...newDivision, companyId: val as string})}
                options={data.companies.map((c: any) => ({ value: c.id, label: `${c.name} (${c.shortcut})` }))}
              />
              <button type="submit" disabled={!newDivision.companyId} className="btn btn-primary !px-3 shrink-0" aria-label={t('إضافة', 'Add')} title={t('إضافة', 'Add')}><PlusCircle className="w-5 h-5" aria-hidden="true"/></button>
            </div>
          </form>

          <div className="flex mb-4">
            <input 
              type="text" 
              placeholder={t('ابحث في الإضافات...', 'Search Additionals...')} 
              className="field w-full text-sm" 
              value={divisionSearch} 
              onChange={e => setDivisionSearch(e.target.value)} 
            />
          </div>

          <ul className="space-y-2 text-sm text-slate-600 max-h-[28rem] overflow-y-auto pe-1">
            {data.divisions
              .filter((d: any) => 
                d.name.toLowerCase().includes(divisionSearch.toLowerCase()) || 
                d.shortcut.toLowerCase().includes(divisionSearch.toLowerCase())
              )
              .map((d: any) => (
              <li key={d.id} className="p-3 bg-white border border-rule rounded-xl flex justify-between items-center gap-3 group hover:border-iph-gold-base transition-colors">
                {editing?.type === 'division' && editing.id === d.id ? (
                  <div className="flex gap-2 flex-1 me-2">
                    <input className="field field-sm flex-1" value={editing.name} onChange={e => setEditing({...editing, name: e.target.value})} />
                    <input className="field field-sm w-16" value={editing.shortcut} onChange={e => setEditing({...editing, shortcut: e.target.value})} />
                    <select className="field field-sm w-24" value={editing.companyId} onChange={e => setEditing({...editing, companyId: Number(e.target.value)})}>
                      {data.companies.map((c: any) => <option key={c.id} value={c.id}>{c.shortcut}</option>)}
                    </select>
                  </div>
                ) : (
                  <span>{d.name} ({d.shortcut})</span>
                )}
                <div className="flex gap-1 reveal shrink-0">
                  {editing?.type === 'division' && editing.id === d.id ? (
                    <>
                      <button onClick={() => handleUpdate('divisions', { name: editing.name, shortcut: editing.shortcut, companyId: editing.companyId })} className="icon-btn icon-btn-ok" aria-label={t('حفظ', 'Save')} title={t('حفظ', 'Save')}><Check className="w-4 h-4"/></button>
                      <button onClick={() => setEditing(null)} className="icon-btn" aria-label={t('إلغاء', 'Cancel')} title={t('إلغاء', 'Cancel')}><X className="w-4 h-4"/></button>
                    </>
                  ) : (
                    <>
                      <button onClick={() => setEditing({ type: 'division', ...d })} className="icon-btn" aria-label={t('تعديل', 'Edit')} title={t('تعديل', 'Edit')}><Pencil className="w-4 h-4"/></button>
                      <button onClick={() => handleDelete('divisions', d.id)} className="icon-btn icon-btn-danger" aria-label={t('حذف', 'Delete')} title={t('حذف', 'Delete')}><Trash2 className="w-4 h-4"/></button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>

        {/* --- DEPARTMENTS --- */}
        <div className="sheet p-5 sm:p-6">
          <h2 className="section-title mb-4">{t('الإدارات', 'Departments')}</h2>
          <form onSubmit={e => handleCreate(e, 'departments', { ...newDepartment, divisionId: Number(newDepartment.divisionId), levelId: Number(newDepartment.levelId) }, () => setNewDepartment({name:'',shortcut:'',divisionId:'',levelId:''}))} className="space-y-3 mb-5">
            <div className="flex flex-col sm:flex-row gap-3">
              <input type="text" placeholder={t('اسم الإدارة', 'Department Name')} className="field flex-1" required value={newDepartment.name} onChange={e => setNewDepartment({...newDepartment, name: e.target.value})} />
              <input type="text" placeholder={t('الاختصار', 'Shortcut')} className="field w-full sm:w-32" required value={newDepartment.shortcut} onChange={e => setNewDepartment({...newDepartment, shortcut: e.target.value})} />
            </div>
            <div className="flex flex-col sm:flex-row gap-3">
              <SearchableSelect
                className="flex-1"
                placeholder={t('اختر الإضافة...', 'Select Additional...')}
                value={newDepartment.divisionId}
                onChange={val => setNewDepartment({...newDepartment, divisionId: val as string})}
                options={data.divisions.map((d: any) => ({ value: d.id, label: `${d.name} (${d.shortcut})` }))}
              />
              <SearchableSelect
                className="w-full sm:w-48"
                placeholder={t('المستوى...', 'Level...')}
                value={newDepartment.levelId}
                onChange={val => setNewDepartment({...newDepartment, levelId: val as string})}
                options={data.levels.map((l: any) => ({ value: l.id, label: `L${l.value} - ${l.name}` }))}
              />
              <button type="submit" disabled={!newDepartment.divisionId || !newDepartment.levelId} className="btn btn-primary !px-3 shrink-0" aria-label={t('إضافة', 'Add')} title={t('إضافة', 'Add')}><PlusCircle className="w-5 h-5" aria-hidden="true"/></button>
            </div>
          </form>

          <div className="flex mb-4">
            <input 
              type="text" 
              placeholder={t('ابحث في الإدارات أو الإضافات...', 'Search Departments or Additionals...')} 
              className="field w-full text-sm" 
              value={departmentSearch} 
              onChange={e => setDepartmentSearch(e.target.value)} 
            />
          </div>

          <ul className="space-y-2 text-sm text-slate-600 max-h-[28rem] overflow-y-auto pe-1">
            {data.departments
              .filter((d: any) => 
                d.name.toLowerCase().includes(departmentSearch.toLowerCase()) || 
                d.shortcut.toLowerCase().includes(departmentSearch.toLowerCase()) ||
                d.division?.name?.toLowerCase().includes(departmentSearch.toLowerCase()) ||
                d.division?.shortcut?.toLowerCase().includes(departmentSearch.toLowerCase())
              )
              .map((d: any) => (
              <li key={d.id} className="p-3 bg-white border border-rule rounded-xl flex justify-between items-center gap-3 group hover:border-iph-gold-base transition-colors">
                {editing?.type === 'department' && editing.id === d.id ? (
                  <div className="flex flex-col gap-2 w-full me-2">
                    <div className="flex gap-2">
                      <input className="field field-sm flex-1" value={editing.name} onChange={e => setEditing({...editing, name: e.target.value})} />
                      <input className="field field-sm w-16" value={editing.shortcut} onChange={e => setEditing({...editing, shortcut: e.target.value})} />
                    </div>
                    <div className="flex gap-2">
                      <select className="field field-sm flex-1" value={editing.divisionId} onChange={e => setEditing({...editing, divisionId: Number(e.target.value)})}>
                        {data.divisions.map((div: any) => <option key={div.id} value={div.id}>{div.shortcut}</option>)}
                      </select>
                      <select className="field field-sm w-32" value={editing.levelId} onChange={e => setEditing({...editing, levelId: Number(e.target.value)})}>
                        {data.levels.map((l: any) => <option key={l.id} value={l.id}>L{l.value} - {l.name}</option>)}
                      </select>
                    </div>
                  </div>
                ) : (
                  <span>{d.name} ({d.shortcut}) - {d.division?.shortcut} - L{d.level?.value} - {d.level?.name}</span>
                )}
                <div className="flex gap-1 reveal shrink-0">
                  {editing?.type === 'department' && editing.id === d.id ? (
                    <>
                      <button onClick={() => handleUpdate('departments', { name: editing.name, shortcut: editing.shortcut, divisionId: editing.divisionId, levelId: editing.levelId })} className="icon-btn icon-btn-ok" aria-label={t('حفظ', 'Save')} title={t('حفظ', 'Save')}><Check className="w-4 h-4"/></button>
                      <button onClick={() => setEditing(null)} className="icon-btn" aria-label={t('إلغاء', 'Cancel')} title={t('إلغاء', 'Cancel')}><X className="w-4 h-4"/></button>
                    </>
                  ) : (
                    <>
                      <button onClick={() => setEditing({ type: 'department', ...d })} className="icon-btn" aria-label={t('تعديل', 'Edit')} title={t('تعديل', 'Edit')}><Pencil className="w-4 h-4"/></button>
                      <button onClick={() => handleDelete('departments', d.id)} className="icon-btn icon-btn-danger" aria-label={t('حذف', 'Delete')} title={t('حذف', 'Delete')}><Trash2 className="w-4 h-4"/></button>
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

export default DepartmentDivision;
