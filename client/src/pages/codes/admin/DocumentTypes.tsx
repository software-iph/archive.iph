import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { apiError } from '../../../api';
import { t } from '../../../i18n';
import { Layers, PlusCircle, Trash2, Pencil, Check, X, FileText, Download, Upload, RotateCcw } from 'lucide-react';
import { API, auth, errorText } from '../../archive/archiveApi';
import SearchableSelect from '../../../components/SearchableSelect';

const DocumentTypes = () => {
  const [data, setData] = useState<any>({ tGroups: [], docTypes: [], divisions: [] });
  const [loading, setLoading] = useState(true);

  const [newDocType, setNewDocType] = useState({ name: '', code: '', tGroupId: '', divisionId: '' });
  const [docTypeSearch, setDocTypeSearch] = useState('');
  const [docTypeTFilter, setDocTypeTFilter] = useState('');

  const [editing, setEditing] = useState<any>(null);

  const fetchData = async () => {
    try {
      const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
      const [tgrps, types, divs] = await Promise.all([
        axios.get(`/api/tgroups`, { headers }).catch(()=>({data:[]})),
        axios.get(`/api/document-types`, { headers }).catch(()=>({data:[]})),
        axios.get(`/api/divisions`, { headers }).catch(()=>({data:[]}))
      ]);
      setData({ tGroups: tgrps.data, docTypes: types.data, divisions: divs.data });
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
          <h1 className="page-title">{t('إعدادات أنواع المستندات', 'Document Types Configuration')}</h1>
        </div>
      </header>

      <div className="sheet p-5 flex items-center gap-4 sm:w-64">
        <div className="p-3 rounded-xl bg-iph-gold-cream ring-1 ring-iph-gold-light text-seal-text"><Layers className="w-6 h-6" aria-hidden="true" /></div>
        <div><p className="text-sm font-medium text-slate-500">{t('أنواع المستندات', 'Doc Types')}</p><p className="text-3xl font-bold text-ink tabular-nums leading-tight">{data.docTypes.length}</p></div>
      </div>

      <div className="sheet p-5 sm:p-6">
        <h2 className="section-title mb-4">{t('أنواع المستندات', 'Document Types')}</h2>
        <form onSubmit={e => handleCreate(e, 'document-types', { ...newDocType, tGroupId: Number(newDocType.tGroupId), divisionId: newDocType.divisionId ? Number(newDocType.divisionId) : null }, () => setNewDocType({name:'',code:'',tGroupId:'',divisionId:''}))} className="flex flex-wrap gap-3 mb-5">
          <input type="text" placeholder={t('اسم نوع المستند (مثال: مستند قياسي)', 'Document Name (e.g. Standard Document)')} className="field flex-1 min-w-[200px]" required value={newDocType.name} onChange={e => setNewDocType({...newDocType, name: e.target.value})} />
          <input type="text" placeholder={t('الرمز (مثال: DOC)', 'Code (e.g. DOC)')} className="field w-full sm:w-32" required value={newDocType.code} onChange={e => setNewDocType({...newDocType, code: e.target.value})} />
          <SearchableSelect
            className="w-full sm:w-48"
            placeholder={t('المجموعة T...', 'T...')}
            value={newDocType.tGroupId}
            onChange={val => setNewDocType({...newDocType, tGroupId: val as string})}
            options={data.tGroups.map((l: any) => ({ value: l.id, label: `T${l.value} - ${l.name}` }))}
          />
          <SearchableSelect
            className="flex-1 min-w-[200px]"
            placeholder={t('جميع الإضافات (عام)', 'All Divisions (Global)')}
            value={newDocType.divisionId}
            onChange={val => setNewDocType({...newDocType, divisionId: val as string})}
            options={[{value: '', label: t('جميع الإضافات (عام)', 'All Divisions (Global)')}, ...data.divisions.map((d: any) => ({ value: d.id, label: `${d.name} (${d.shortcut})` }))]}
          />
          <button type="submit" disabled={!newDocType.tGroupId} className="btn btn-primary !px-3 shrink-0" aria-label={t('إضافة', 'Add')} title={t('إضافة', 'Add')}><PlusCircle className="w-5 h-5" aria-hidden="true"/></button>
        </form>

        <div className="flex flex-col sm:flex-row gap-3 mb-4">
          <input 
            type="text" 
            placeholder={t('ابحث بالاسم أو الرمز...', 'Search by name or code...')} 
            className="field flex-1 text-sm" 
            value={docTypeSearch} 
            onChange={e => setDocTypeSearch(e.target.value)} 
          />
          <select 
            className="field w-full sm:w-48 text-sm" 
            value={docTypeTFilter} 
            onChange={e => setDocTypeTFilter(e.target.value)}
          >
            <option value="">{t('جميع المجموعات T', 'All T groups')}</option>
            {data.tGroups.map((l: any) => <option key={l.id} value={l.id}>T{l.value} - {l.name}</option>)}
          </select>
        </div>

        <ul className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm text-slate-600 max-h-[28rem] overflow-y-auto pe-1">
          {data.docTypes
            .filter((dt: any) => 
              (dt.name.toLowerCase().includes(docTypeSearch.toLowerCase()) || dt.code.toLowerCase().includes(docTypeSearch.toLowerCase())) &&
              (docTypeTFilter === '' || dt.tGroupId.toString() === docTypeTFilter.toString())
            )
            .map((dt: any) => (
            <li key={dt.id} className="p-4 bg-white border border-rule rounded-xl flex justify-between items-start gap-3 group hover:border-iph-gold-base transition-colors">
              {editing?.type === 'doctype' && editing.id === dt.id ? (
                <div className="flex flex-col gap-3 w-full me-4">
                  <input className="field field-sm w-full" placeholder={t('اسم نوع المستند', 'Document Name')} value={editing.name} onChange={e => setEditing({...editing, name: e.target.value})} />
                  <div className="flex gap-2 relative z-20">
                    <input className="field field-sm w-24" placeholder={t('الرمز', 'Code')} value={editing.code} onChange={e => setEditing({...editing, code: e.target.value})} />
                    <div className="flex-1">
                      <SearchableSelect
                        className="w-full text-sm"
                        placeholder={t('اختر المجموعة T...', 'Select T-Group...')}
                        value={editing.tGroupId}
                        onChange={val => setEditing({...editing, tGroupId: Number(val)})}
                        options={data.tGroups.map((l: any) => ({ value: l.id, label: `T${l.value} - ${l.name}` }))}
                      />
                    </div>
                  </div>
                  <div className="relative z-10 w-full">
                    <SearchableSelect
                      className="w-full text-sm"
                      placeholder={t('جميع الإضافات (عام)', 'All Divisions (Global)')}
                      value={editing.divisionId || ''}
                      onChange={val => setEditing({...editing, divisionId: val ? Number(val) : null})}
                      options={[{value: '', label: t('جميع الإضافات (عام)', 'All Divisions (Global)')}, ...data.divisions.map((d: any) => ({ value: d.id, label: `${d.name} (${d.shortcut})` }))]}
                    />
                  </div>
                </div>
              ) : (
                <div className="flex flex-col pe-4">
                  <span className="font-semibold text-slate-800 leading-snug">{dt.name}</span>
                  <span className="text-sm text-slate-600 mt-2 font-medium">{dt.code} • T{dt.tGroup?.value} - {dt.tGroup?.name}</span>
                  <span className="text-xs text-slate-400 mt-1">{dt.division ? `${t('مقتصر على:', 'Restricted to:')} ${dt.division.name}` : t('متاح لجميع الإضافات', 'Available to All Divisions')}</span>
                  <TemplateControls dt={dt} onChanged={fetchData} />
                </div>
              )}
              <div className="flex gap-1 reveal shrink-0 -mt-1">
                {editing?.type === 'doctype' && editing.id === dt.id ? (
                  <>
                    <button onClick={() => handleUpdate('document-types', { name: editing.name, code: editing.code, tGroupId: editing.tGroupId, divisionId: editing.divisionId })} className="icon-btn icon-btn-ok" aria-label={t('حفظ', 'Save')} title={t('حفظ', 'Save')}><Check className="w-4 h-4"/></button>
                    <button onClick={() => setEditing(null)} className="icon-btn" aria-label={t('إلغاء', 'Cancel')} title={t('إلغاء', 'Cancel')}><X className="w-4 h-4"/></button>
                  </>
                ) : (
                  <>
                    <button onClick={() => setEditing({ type: 'doctype', ...dt })} className="icon-btn" aria-label={t('تعديل', 'Edit')} title={t('تعديل', 'Edit')}><Pencil className="w-4 h-4"/></button>
                    <button onClick={() => handleDelete('document-types', dt.id)} className="icon-btn icon-btn-danger" aria-label={t('حذف', 'Delete')} title={t('حذف', 'Delete')}><Trash2 className="w-4 h-4"/></button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};

// The Word template filled when a code of this type is archived. Without one, the built-in IPH letter is used.
const TemplateControls = ({ dt, onChanged }: { dt: any; onChanged: () => void }) => {
  const [busy, setBusy] = useState(false);
  const pick = React.useRef<HTMLInputElement>(null);
  const small = 'inline-flex items-center gap-1 text-xs font-semibold text-seal-text hover:text-ink px-1.5 min-h-8 rounded-md hover:bg-iph-gold-cream transition-colors';

  const download = async () => {
    try {
      const res = await axios.get(`${API}/document-types/${dt.id}/template`, { ...auth(), responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = dt.templateName || `${dt.code}-template.docx`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) { alert(await errorText(err, t('تعذر تنزيل القالب', 'Could not download the template'))); }
  };
  const upload = async (file: File) => {
    setBusy(true);
    try {
      const form = new FormData();
      form.append('file', file);
      await axios.put(`${API}/document-types/${dt.id}/template`, form, auth());
      onChanged();
    } catch (err) { alert(await errorText(err, t('تعذر رفع القالب', 'Could not upload the template'))); }
    finally { setBusy(false); if (pick.current) pick.current.value = ''; }
  };
  const reset = async () => {
    if (!window.confirm(t('الرجوع إلى قالب الرسالة الافتراضي لهذا النوع؟', 'Go back to the default letter template for this type?'))) return;
    try { await axios.delete(`${API}/document-types/${dt.id}/template`, auth()); onChanged(); }
    catch (err) { alert(await errorText(err, t('تعذرت إعادة الضبط', 'Could not reset'))); }
  };

  return (
    <div className="mt-3 pt-3 border-t border-dashed border-rule">
      <span className="flex items-center gap-1.5 text-xs text-text-muted">
        <FileText className="w-3.5 h-3.5 text-seal-text shrink-0" aria-hidden="true" />
        {t('قالب Word:', 'Word template:')}
        <span className={`truncate ${dt.templateFile ? 'font-semibold text-ink' : ''}`} dir="auto">{dt.templateFile ? dt.templateName : t('رسالة IPH الافتراضية', 'Default IPH letter')}</span>
      </span>
      <div className="flex flex-wrap gap-1 mt-1.5 -ms-1.5">
        <button type="button" className={small} onClick={download}><Download className="w-3.5 h-3.5" aria-hidden="true" />{t('تنزيل', 'Download')}</button>
        <button type="button" className={small} onClick={() => pick.current?.click()} disabled={busy}><Upload className="w-3.5 h-3.5" aria-hidden="true" />{busy ? t('جار الرفع...', 'Uploading...') : t('رفع قالب', 'Upload template')}</button>
        {dt.templateFile && <button type="button" className={small} onClick={reset}><RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />{t('الافتراضي', 'Use default')}</button>}
        <input ref={pick} type="file" accept=".docx" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) upload(f); }} />
      </div>
    </div>
  );
};

export default DocumentTypes;
