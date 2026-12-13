import { useEffect, useState } from 'react';
import axios from 'axios';
import { FolderPlus, Save, Trash2, UserPlus, X } from 'lucide-react';
import Modal from './Modal';
import { DirectorySearch, InviteDialog } from './ArchiveUsers';
import { t } from '../../i18n';
import {
  API, auth, errorText, fetchAuthOptions, inputClass, labelClass, primaryBtn, secondaryBtn, dangerBtn,
  type ArchiveUser, type Folder, type InviteResult,
} from './archiveApi';

type Props = {
  folder: Folder;
  isAdmin: boolean;
  onClose: () => void;
  onChanged: (selectId?: number | null) => void;
};

type PermRow = { canView: boolean; canAdd: boolean; canEdit: boolean; canDelete: boolean };
const EMPTY: PermRow = { canView: false, canAdd: false, canEdit: false, canDelete: false };
const PERM_COLUMNS: [keyof PermRow, string][] = [
  ['canView', t('عرض', 'View')], ['canAdd', t('إضافة', 'Add')], ['canEdit', t('تعديل', 'Edit')], ['canDelete', t('حذف', 'Delete')],
];

const FolderSettings = ({ folder, isAdmin, onClose, onChanged }: Props) => {
  const [name, setName] = useState(folder.name);
  const [subName, setSubName] = useState('');
  const [ownerId, setOwnerId] = useState(String(folder.owner?.id || ''));
  const [users, setUsers] = useState<ArchiveUser[]>([]);
  const [perms, setPerms] = useState<Record<number, PermRow>>({});
  const [saved, setSaved] = useState<Record<number, PermRow>>({});
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const isRoot = folder.parentId === null;
  // New user made here: archive only (no code generation), with access to this folder.
  const [adding, setAdding] = useState(false);
  const [microsoft, setMicrosoft] = useState(false);
  const [inviteResult, setInviteResult] = useState<InviteResult | null>(null);
  useEffect(() => { fetchAuthOptions().then(o => setMicrosoft(o.microsoft)); }, []);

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
      setMessage({ ok: false, text: await errorText(err, t('تعذر تحميل الصلاحيات', 'Could not load permissions')) });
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
      setMessage({ ok: false, text: await errorText(err, t('تعذر تنفيذ العملية', 'Could not complete the action')) });
    }
  };

  const rename = () => run(() => axios.put(`${API}/folders/${folder.id}`, { name }, auth()), t('تم تغيير الاسم', 'Name changed'), () => onChanged());
  const changeOwner = () => run(() => axios.put(`${API}/folders/${folder.id}`, { ownerId: Number(ownerId) }, auth()), t('تم تغيير المالك', 'Owner changed'), () => onChanged());
  const addSub = () =>
    run(async () => {
      await axios.post(`${API}/folders`, { name: subName, parentId: folder.id }, auth());
      setSubName('');
      onChanged();
    }, t(`تم إنشاء المجلد الفرعي "${subName.trim()}"`, `Subfolder "${subName.trim()}" created`));
  const remove = () => {
    if (!window.confirm(t(`حذف المجلد "${folder.name}"؟`, `Delete the folder "${folder.name}"?`))) return;
    run(() => axios.delete(`${API}/folders/${folder.id}`, auth()), t('تم حذف المجلد', 'Folder deleted'), () => { onChanged(null); onClose(); });
  };

  const toggle = (userId: number, key: keyof PermRow) => {
    const row = { ...(perms[userId] || EMPTY), [key]: !(perms[userId] || EMPTY)[key] };
    // Add / edit / delete need view; removing view removes everything.
    if (key !== 'canView' && row[key]) row.canView = true;
    if (key === 'canView' && !row.canView) Object.assign(row, EMPTY);
    setPerms({ ...perms, [userId]: row });
  };
  const savePerm = (userId: number) =>
    run(() => axios.put(`${API}/folders/${folder.id}/permissions`, { userId, ...(perms[userId] || EMPTY) }, auth()), t('تم حفظ الصلاحيات', 'Permissions saved'), () =>
      setSaved({ ...saved, [userId]: perms[userId] || EMPTY }));
  const dirty = (userId: number) => JSON.stringify(perms[userId] || EMPTY) !== JSON.stringify(saved[userId] || EMPTY);

  return (
    <Modal title={t(`إعدادات المجلد: ${folder.name}`, `Folder settings: ${folder.name}`)} onClose={onClose} wide>
      <div className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <label className={labelClass} htmlFor="fname">{t('اسم المجلد', 'Folder name')}</label>
            <div className="flex gap-2">
              <input id="fname" className={inputClass} value={name} onChange={e => setName(e.target.value)} />
              <button className={secondaryBtn} onClick={rename} disabled={!name.trim() || name === folder.name} aria-label={t('حفظ الاسم', 'Save name')} title={t('حفظ الاسم', 'Save name')}><Save className="w-4 h-4" /></button>
            </div>
          </div>
          <div>
            <label className={labelClass} htmlFor="sub">{t('مجلد فرعي جديد', 'New subfolder')}</label>
            <div className="flex gap-2">
              <input id="sub" className={inputClass} placeholder={t('اسم المجلد الفرعي', 'Subfolder name')} value={subName} onChange={e => setSubName(e.target.value)} />
              <button className={primaryBtn} onClick={addSub} disabled={!subName.trim()} aria-label={t('إنشاء المجلد الفرعي', 'Create subfolder')} title={t('إنشاء المجلد الفرعي', 'Create subfolder')}><FolderPlus className="w-4 h-4" /></button>
            </div>
          </div>
          {isAdmin && isRoot && (
            <div className="md:col-span-2">
              <label className={labelClass} htmlFor="owner">{t('مالك المجلد الرئيسي', 'Main folder owner')}</label>
              <div className="flex gap-2">
                <select id="owner" className={inputClass} value={ownerId} onChange={e => setOwnerId(e.target.value)}>
                  {folder.owner && <option value={folder.owner.id}>{folder.owner.name || folder.owner.email}</option>}
                  {users.map(u => <option key={u.id} value={u.id}>{u.name || u.email} ({u.email})</option>)}
                </select>
                <button className={secondaryBtn} onClick={changeOwner} disabled={ownerId === String(folder.owner?.id)}>{t('تغيير', 'Change')}</button>
              </div>
            </div>
          )}
        </div>

        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <h4 className="font-serif font-bold text-ink">{t('صلاحيات المستخدمين', 'User permissions')}</h4>
            {!adding && (
              <button type="button" className={`${secondaryBtn} !min-h-10`} onClick={() => setAdding(true)}>
                <UserPlus className="w-4 h-4" aria-hidden="true" /> {t('إنشاء مستخدم لهذا المجلد', 'Create a user for this folder')}
              </button>
            )}
          </div>
          {adding && (
            <NewFolderUser
              folder={folder}
              microsoft={microsoft}
              onCancel={() => setAdding(false)}
              onCreated={(text, invite) => { setAdding(false); setMessage({ ok: true, text }); load(); if (invite) setInviteResult(invite); }}
            />
          )}
          <p className="text-xs text-slate-500 mb-3">{t('الصلاحية على هذا المجلد تشمل كل مجلداته الفرعية. مالك المجلد لديه كل الصلاحيات دائما.', 'Permissions on this folder cover all its subfolders. The folder owner always has full permissions.')}</p>
          {users.length === 0 ? (
            <p className="text-sm text-slate-400 bg-slate-50 rounded-lg p-4 text-center">{t('لا يوجد مستخدمون بعد. أنشئ مستخدما لهذا المجلد من الزر أعلاه.', 'No users yet. Create a user for this folder with the button above.')}</p>
          ) : (
            <>
            {/* Phones: one card per user */}
            <ul className="md:hidden divide-y divide-slate-100 border border-slate-200 rounded-xl">
              {users.map(u => (
                <li key={u.id} className={`p-3.5 ${!u.isActive ? 'opacity-50' : ''}`}>
                  <div className="flex items-center gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="font-medium truncate">{u.name || u.email}</div>
                      <div className="text-xs text-slate-400 truncate">{u.email}{!u.isActive && t(' — موقوف', ' — disabled')}</div>
                    </div>
                    <button className={`${primaryBtn} !px-4 shrink-0`} disabled={!dirty(u.id)} onClick={() => savePerm(u.id)}>{t('حفظ', 'Save')}</button>
                  </div>
                  <div className="grid grid-cols-2 gap-2 mt-3">
                    {PERM_COLUMNS.map(([k, l]) => (
                      <label key={k} className="flex items-center gap-2 min-h-10 px-2.5 rounded-lg border border-rule bg-sheet text-sm has-[:checked]:border-seal has-[:checked]:bg-iph-gold-cream transition-colors">
                        <input type="checkbox" className="w-4 h-4 accent-iph-burgundy shrink-0" checked={(perms[u.id] || EMPTY)[k]} onChange={() => toggle(u.id, k)}
                          aria-label={`${l} — ${u.name || u.email}`} />
                        <span className="truncate">{l}</span>
                      </label>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
            <div className="hidden md:block overflow-x-auto border border-slate-200 rounded-xl">
              <table className="ledger">
                <thead>
                  <tr>
                    <th className="p-3 text-start">{t('المستخدم', 'User')}</th>
                    {PERM_COLUMNS.map(([, l]) => <th key={l} className="p-3 text-center">{l}</th>)}
                    <th className="p-3" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map(u => (
                    <tr key={u.id} className={!u.isActive ? 'opacity-50' : ''}>
                      <td className="p-3">
                        <div className="font-medium">{u.name || u.email}</div>
                        <div className="text-xs text-slate-400">{u.email}{!u.isActive && t(' — موقوف', ' — disabled')}</div>
                      </td>
                      {PERM_COLUMNS.map(([k]) => (
                        <td key={k} className="p-3 text-center">
                          <input type="checkbox" className="w-4 h-4 accent-iph-burgundy" checked={(perms[u.id] || EMPTY)[k]} onChange={() => toggle(u.id, k)}
                            aria-label={`${PERM_COLUMNS.find(c => c[0] === k)![1]} — ${u.name || u.email}`} />
                        </td>
                      ))}
                      <td className="p-3 text-end">
                        <button className={`${primaryBtn} !px-3 !py-1.5`} disabled={!dirty(u.id)} onClick={() => savePerm(u.id)}>{t('حفظ', 'Save')}</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            </>
          )}
        </div>

        {message && (
          <div className={`p-3 rounded-lg text-sm border ${message.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-rose-50 border-rose-200 text-rose-700'}`} role="status">
            {message.text}
          </div>
        )}

        {(!isRoot || isAdmin) && (
          <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center gap-x-3 gap-y-2">
            <button className={`${dangerBtn} max-sm:w-full`} onClick={remove}><Trash2 className="w-4 h-4" /> {t('حذف المجلد', 'Delete folder')}</button>
            <span className="text-xs text-slate-400">{t('يجب أن يكون المجلد فارغا', 'The folder must be empty')}</span>
          </div>
        )}
      </div>
      {inviteResult && <InviteDialog result={inviteResult} onClose={() => setInviteResult(null)} />}
    </Modal>
  );
};

// Creates an archive-only user (no code generation) and gives them view access to this folder.
// The access can then be widened with the checkboxes in the list.
const NewFolderUser = ({ folder, microsoft, onCancel, onCreated }: {
  folder: Folder; microsoft: boolean; onCancel: () => void; onCreated: (message: string, invite?: InviteResult) => void;
}) => {
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const res = await axios.post(`${API}/users`, { ...form, password: microsoft ? undefined : form.password }, auth());
      await axios.put(`${API}/folders/${folder.id}/permissions`, { userId: res.data.id, canView: true }, auth());
      onCreated(
        t(`تم إنشاء ${form.name} ومنحه صلاحية العرض على هذا المجلد`, `${form.name} was created and can now view this folder`),
        res.data.invite ? { invite: res.data.invite, inviteText: res.data.inviteText, email: res.data.email } : undefined,
      );
    } catch (err) {
      setError(await errorText(err, t('تعذر إنشاء المستخدم', 'Could not create the user')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="mb-4 rounded-2xl border border-seal/40 bg-iph-gold-cream/50 p-4 space-y-3 fade-in">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold text-ink">{t('مستخدم جديد لهذا المجلد', 'New user for this folder')}</p>
          <p className="text-xs text-text-muted mt-0.5">{t('للأرشيف فقط، لا ينشئ رموزا. يحصل على صلاحية العرض على هذا المجلد، ويمكنك زيادتها من القائمة.',
            'Archive only, no code generation. They get view access to this folder; you can widen it in the list.')}</p>
        </div>
        <button type="button" className="icon-btn shrink-0" onClick={onCancel} aria-label={t('إلغاء', 'Cancel')} title={t('إلغاء', 'Cancel')}><X className="w-4 h-4" /></button>
      </div>
      {microsoft && <DirectorySearch onPick={p => setForm(f => ({ ...f, name: p.name || f.name, email: p.email }))} />}
      <div className={`grid gap-3 ${microsoft ? 'sm:grid-cols-2' : 'sm:grid-cols-3'}`}>
        <div>
          <label className={labelClass} htmlFor="nfu-name">{t('الاسم الكامل', 'Full name')}</label>
          <input id="nfu-name" className={inputClass} required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
        </div>
        <div>
          <label className={labelClass} htmlFor="nfu-email">{microsoft ? t('بريد حساب Microsoft', 'Microsoft account email') : t('البريد الإلكتروني', 'Email')}</label>
          <input id="nfu-email" type="email" dir="ltr" className={inputClass} required value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
        </div>
        {!microsoft && (
          <div>
            <label className={labelClass} htmlFor="nfu-pass">{t('كلمة المرور', 'Password')}</label>
            <input id="nfu-pass" type="password" dir="ltr" autoComplete="new-password" minLength={6} required className={inputClass}
              value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} />
          </div>
        )}
      </div>
      {error && <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-sm" role="alert">{error}</div>}
      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
        <button type="button" className={secondaryBtn} onClick={onCancel}>{t('إلغاء', 'Cancel')}</button>
        <button type="submit" className={primaryBtn} disabled={saving}><UserPlus className="w-4 h-4" aria-hidden="true" /> {saving ? t('جار الإنشاء...', 'Creating...') : t('إنشاء المستخدم', 'Create user')}</button>
      </div>
    </form>
  );
};

export default FolderSettings;
