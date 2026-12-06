import { useEffect, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { FolderPlus, Save, Trash2, UserPlus } from 'lucide-react';
import Modal from './Modal';
import {
  API, auth, errorText, inputClass, labelClass, primaryBtn, secondaryBtn, dangerBtn,
  type ArchiveUser, type Folder,
} from './archiveApi';

type Props = {
  folder: Folder;
  isAdmin: boolean;
  onClose: () => void;
  onChanged: (selectId?: number | null) => void;
};

type PermRow = { canView: boolean; canAdd: boolean; canEdit: boolean; canDelete: boolean };
const EMPTY: PermRow = { canView: false, canAdd: false, canEdit: false, canDelete: false };
const PERM_COLUMNS: [keyof PermRow, string][] = [['canView', 'عرض'], ['canAdd', 'إضافة'], ['canEdit', 'تعديل'], ['canDelete', 'حذف']];

const FolderSettings = ({ folder, isAdmin, onClose, onChanged }: Props) => {
  const [name, setName] = useState(folder.name);
  const [subName, setSubName] = useState('');
  const [ownerId, setOwnerId] = useState(String(folder.owner?.id || ''));
  const [users, setUsers] = useState<ArchiveUser[]>([]);
  const [perms, setPerms] = useState<Record<number, PermRow>>({});
  const [saved, setSaved] = useState<Record<number, PermRow>>({});
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const isRoot = folder.parentId === null;

  const load = async () => {
    try {
      const [u, p] = await Promise.all([
        axios.get(`${API}/users`, auth()),
        axios.get(`${API}/folders/${folder.id}/permissions`, auth()),
      ]);
      // The folder owner always has full access, so leave them out of the list.
      setUsers((u.data as ArchiveUser[]).filter(x => x.id !== folder.owner?.id && x.role !== 'ADMIN'));
      const map: Record<number, PermRow> = {};
      for (const row of p.data) map[row.userId] = { canView: row.canView, canAdd: row.canAdd, canEdit: row.canEdit, canDelete: row.canDelete };
      setPerms(map);
      setSaved(map);
    } catch (err) {
      setMessage({ ok: false, text: await errorText(err, 'تعذر تحميل الصلاحيات') });
    }
  };
  useEffect(() => { load(); }, [folder.id]);

  const run = async (fn: () => Promise<unknown>, okText: string, after?: () => void) => {
    setMessage(null);
    try {
      await fn();
      setMessage({ ok: true, text: okText });
      after?.();
    } catch (err) {
      setMessage({ ok: false, text: await errorText(err, 'تعذر تنفيذ العملية') });
    }
  };

  const rename = () => run(() => axios.put(`${API}/folders/${folder.id}`, { name }, auth()), 'تم تغيير الاسم', () => onChanged());
  const changeOwner = () => run(() => axios.put(`${API}/folders/${folder.id}`, { ownerId: Number(ownerId) }, auth()), 'تم تغيير المالك', () => onChanged());
  const addSub = () =>
    run(async () => {
      await axios.post(`${API}/folders`, { name: subName, parentId: folder.id }, auth());
      setSubName('');
      onChanged();
    }, `تم إنشاء المجلد الفرعي "${subName.trim()}"`);
  const remove = () => {
    if (!window.confirm(`حذف المجلد "${folder.name}"؟`)) return;
    run(() => axios.delete(`${API}/folders/${folder.id}`, auth()), 'تم حذف المجلد', () => { onChanged(null); onClose(); });
  };

  const toggle = (userId: number, key: keyof PermRow) => {
    const row = { ...(perms[userId] || EMPTY), [key]: !(perms[userId] || EMPTY)[key] };
    // Add / edit / delete need view; removing view removes everything.
    if (key !== 'canView' && row[key]) row.canView = true;
    if (key === 'canView' && !row.canView) Object.assign(row, EMPTY);
    setPerms({ ...perms, [userId]: row });
  };
  const savePerm = (userId: number) =>
    run(() => axios.put(`${API}/folders/${folder.id}/permissions`, { userId, ...(perms[userId] || EMPTY) }, auth()), 'تم حفظ الصلاحيات', () =>
      setSaved({ ...saved, [userId]: perms[userId] || EMPTY }));
  const dirty = (userId: number) => JSON.stringify(perms[userId] || EMPTY) !== JSON.stringify(saved[userId] || EMPTY);

  return (
    <Modal title={`إعدادات المجلد: ${folder.name}`} onClose={onClose} wide>
      <div className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <label className={labelClass} htmlFor="fname">اسم المجلد</label>
            <div className="flex gap-2">
              <input id="fname" className={inputClass} value={name} onChange={e => setName(e.target.value)} />
              <button className={secondaryBtn} onClick={rename} disabled={!name.trim() || name === folder.name} aria-label="حفظ الاسم" title="حفظ الاسم"><Save className="w-4 h-4" /></button>
            </div>
          </div>
          <div>
            <label className={labelClass} htmlFor="sub">مجلد فرعي جديد</label>
            <div className="flex gap-2">
              <input id="sub" className={inputClass} placeholder="اسم المجلد الفرعي" value={subName} onChange={e => setSubName(e.target.value)} />
              <button className={primaryBtn} onClick={addSub} disabled={!subName.trim()} aria-label="إنشاء المجلد الفرعي" title="إنشاء المجلد الفرعي"><FolderPlus className="w-4 h-4" /></button>
            </div>
          </div>
          {isAdmin && isRoot && (
            <div className="md:col-span-2">
              <label className={labelClass} htmlFor="owner">مالك المجلد الرئيسي</label>
              <div className="flex gap-2">
                <select id="owner" className={inputClass} value={ownerId} onChange={e => setOwnerId(e.target.value)}>
                  {folder.owner && <option value={folder.owner.id}>{folder.owner.name || folder.owner.email}</option>}
                  {users.map(u => <option key={u.id} value={u.id}>{u.name || u.email} ({u.email})</option>)}
                </select>
                <button className={secondaryBtn} onClick={changeOwner} disabled={ownerId === String(folder.owner?.id)}>تغيير</button>
              </div>
            </div>
          )}
        </div>

        <div>
          <div className="flex items-center justify-between mb-2">
            <h4 className="font-bold text-iph-burgundy">صلاحيات المستخدمين</h4>
            <Link to="/users" className="text-sm text-iph-gold-dark hover:underline inline-flex items-center gap-1" onClick={onClose}>
              <UserPlus className="w-4 h-4" /> إنشاء مستخدم جديد
            </Link>
          </div>
          <p className="text-xs text-slate-500 mb-3">الصلاحية على هذا المجلد تشمل كل مجلداته الفرعية. مالك المجلد لديه كل الصلاحيات دائما.</p>
          {users.length === 0 ? (
            <p className="text-sm text-slate-400 bg-slate-50 rounded-lg p-4 text-center">لا يوجد مستخدمون بعد. أنشئ مستخدما من صفحة المستخدمين.</p>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-slate-500 text-xs">
                  <tr>
                    <th className="p-3 text-right">المستخدم</th>
                    {PERM_COLUMNS.map(([, l]) => <th key={l} className="p-3">{l}</th>)}
                    <th className="p-3" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map(u => (
                    <tr key={u.id} className={!u.isActive ? 'opacity-50' : ''}>
                      <td className="p-3">
                        <div className="font-medium">{u.name || u.email}</div>
                        <div className="text-xs text-slate-400">{u.email}{!u.isActive && ' — موقوف'}</div>
                      </td>
                      {PERM_COLUMNS.map(([k]) => (
                        <td key={k} className="p-3 text-center">
                          <input type="checkbox" className="w-4 h-4 accent-iph-burgundy" checked={(perms[u.id] || EMPTY)[k]} onChange={() => toggle(u.id, k)}
                            aria-label={`${PERM_COLUMNS.find(c => c[0] === k)![1]} — ${u.name || u.email}`} />
                        </td>
                      ))}
                      <td className="p-3 text-left">
                        <button className={`${primaryBtn} !px-3 !py-1.5`} disabled={!dirty(u.id)} onClick={() => savePerm(u.id)}>حفظ</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {message && (
          <div className={`p-3 rounded-lg text-sm border ${message.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-rose-50 border-rose-200 text-rose-700'}`} role="status">
            {message.text}
          </div>
        )}

        {(!isRoot || isAdmin) && (
          <div className="pt-4 border-t border-slate-100">
            <button className={dangerBtn} onClick={remove}><Trash2 className="w-4 h-4" /> حذف المجلد</button>
            <span className="text-xs text-slate-400 mr-3">يجب أن يكون المجلد فارغا</span>
          </div>
        )}
      </div>
    </Modal>
  );
};

export default FolderSettings;
