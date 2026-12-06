import axios from 'axios';

// The archive server runs on port 3002 (see server/.env).
export const SERVER = `http://${window.location.hostname}:3002/api`;
export const API = `${SERVER}/archive`;
export const AUTH_API = `${SERVER}/auth`;
export const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });

export type Perms = { view: boolean; add: boolean; edit: boolean; delete: boolean; manage: boolean };
export type PersonRef = { id: number; name: string | null; email: string };

export type Folder = {
  id: number;
  name: string;
  parentId: number | null;
  owner: PersonRef | null;
  recordCount: number;
  perms: Perms;
};

export type ArchiveFileInfo = { id: number; originalName: string; mimeType: string; size: number; createdAt: string };

export type ArchiveRecord = {
  id: number;
  folderId: number;
  folder: { id: number; name: string };
  mailType: 'INCOMING' | 'OUTGOING';
  party: string;
  referenceNumber: string;
  subject: string;
  notes: string | null;
  letterDate: string;
  recipientName: string | null;
  documentInfo: string | null;
  fileName: string;
  files: ArchiveFileInfo[];
  createdBy: PersonRef;
  updatedBy: PersonRef | null;
  createdAt: string;
  updatedAt: string;
  perms: Perms;
};

export type ArchiveUser = {
  id: number;
  name: string | null;
  email: string;
  role: string;
  isActive: boolean;
  createdById: number | null;
  createdAt: string;
};

export const MAIL_TYPE_LABEL: Record<string, string> = { INCOMING: 'وارد', OUTGOING: 'صادر' };

export const ACTION_LABEL: Record<string, string> = {
  LOGIN: 'تسجيل دخول',
  FOLDER_CREATE: 'إنشاء مجلد',
  FOLDER_RENAME: 'إعادة تسمية مجلد',
  FOLDER_OWNER_CHANGE: 'تغيير مالك المجلد',
  FOLDER_DELETE: 'حذف مجلد',
  PERMISSION_SET: 'منح / تعديل صلاحية',
  PERMISSION_REMOVE: 'إلغاء صلاحية',
  USER_CREATE: 'إنشاء مستخدم',
  USER_UPDATE: 'تعديل مستخدم',
  USER_DISABLE: 'إيقاف مستخدم',
  USER_ENABLE: 'تفعيل مستخدم',
  RECORD_CREATE: 'إضافة سجل',
  RECORD_UPDATE: 'تعديل سجل',
  RECORD_DELETE: 'حذف سجل',
  FILE_UPLOAD: 'رفع ملف',
  FILE_DELETE: 'حذف ملف',
  FILE_VIEW: 'عرض ملف',
  FILE_DOWNLOAD: 'تنزيل ملف',
};

export const FIELD_LABEL: Record<string, string> = {
  mailType: 'نوع البريد',
  party: 'الجهة',
  referenceNumber: 'الرقم الإشاري',
  subject: 'الموضوع',
  notes: 'ملاحظات',
  letterDate: 'تاريخ الرسالة',
  recipientName: 'اسم المستلم',
  documentInfo: 'الوثيقة',
  fileName: 'اسم الملف',
  folderId: 'المجلد',
};

export const ACCEPT_FILES = '.pdf,.jpg,.jpeg,.png,.webp,.gif,.doc,.docx,.xls,.xlsx';

export const personName = (p?: PersonRef | null) => (p ? p.name || p.email : '—');

export const formatDate = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString('ar-LY-u-nu-latn', { year: 'numeric', month: '2-digit', day: '2-digit' }) : '—';

export const formatDateTime = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString('ar-LY-u-nu-latn', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';

export const formatSize = (bytes: number) =>
  bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(0)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

export const isImage = (mime: string) => mime.startsWith('image/');
export const isPdf = (mime: string) => mime === 'application/pdf';

// Files need the login token, so fetch them as a blob instead of a plain link.
export const fetchFileUrl = async (fileId: number, download = false) => {
  const res = await axios.get(`${API}/files/${fileId}${download ? '?download=1' : ''}`, { ...auth(), responseType: 'blob' });
  return URL.createObjectURL(res.data);
};

export const downloadFile = async (file: ArchiveFileInfo) => {
  const url = await fetchFileUrl(file.id, true);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.originalName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
};

// Error message from the server (blob responses included).
export const errorText = async (err: unknown, fallback: string) => {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data;
    if (data instanceof Blob) {
      try { return JSON.parse(await data.text())?.error || fallback; } catch { return fallback; }
    }
    if (typeof (data as any)?.error === 'string') return (data as any).error;
  }
  return fallback;
};

export const inputClass =
  'w-full border border-slate-200 p-2.5 rounded-lg text-sm focus:outline-none focus:border-iph-gold-dark focus:ring-1 focus:ring-iph-gold-dark bg-white';
export const labelClass = 'block text-slate-700 text-sm font-semibold mb-1.5';
export const primaryBtn =
  'inline-flex items-center gap-2 bg-iph-burgundy hover:bg-iph-gold-dark text-white text-sm font-semibold px-4 py-2 rounded-lg shadow-sm transition-colors disabled:opacity-50';
export const secondaryBtn =
  'inline-flex items-center gap-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-semibold px-4 py-2 rounded-lg transition-colors disabled:opacity-50';
export const dangerBtn =
  'inline-flex items-center gap-2 bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold px-4 py-2 rounded-lg shadow-sm transition-colors disabled:opacity-50';
