import axios from 'axios';

// Same address as the website: nginx (production) or the Vite proxy (development) sends /api to the server.
export const SERVER = "/api";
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
  foundInFile?: boolean; // search matched words inside an attached file
};

export type ArchiveUser = {
  id: number;
  name: string | null;
  email: string;
  role: string;
  isActive: boolean;
  createdById: number | null;
  createdAt: string;
  totpEnabled: boolean;
  microsoftId: string | null; // set after the first "Sign in with Microsoft"
};

// Which sign-in methods the server offers.
export type AuthOptions = { microsoft: boolean; inviteMail?: boolean };
export const fetchAuthOptions = async (): Promise<AuthOptions> => {
  try {
    const res = await fetch(`${AUTH_API}/options`);
    return res.ok ? await res.json() : { microsoft: false };
  } catch {
    return { microsoft: false };
  }
};

// Result of adding a Microsoft user or pressing "invite": was the email sent, and the text to send by hand.
export type InviteResult = { invite: 'sent' | 'off' | 'failed'; inviteText: string; email?: string };

export const MAIL_TYPE_LABEL: Record<string, string> = { INCOMING: 'وارد', OUTGOING: 'صادر' };

export const ACTION_LABEL: Record<string, string> = {
  LOGIN: 'تسجيل دخول',
  LOGIN_LOCKED: 'إيقاف الدخول بعد محاولات خاطئة',
  RECORDS_EXPORT: 'تصدير إلى Excel',
  MFA_ENABLE: 'تفعيل التحقق بخطوتين',
  MFA_RESET: 'إعادة ضبط التحقق بخطوتين',
  FOLDER_CREATE: 'إنشاء مجلد',
  FOLDER_RENAME: 'إعادة تسمية مجلد',
  FOLDER_OWNER_CHANGE: 'تغيير مالك المجلد',
  FOLDER_DELETE: 'حذف مجلد',
  PERMISSION_SET: 'منح / تعديل صلاحية',
  PERMISSION_REMOVE: 'إلغاء صلاحية',
  USER_CREATE: 'إنشاء مستخدم',
  USER_INVITE: 'إرسال دعوة بالبريد',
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

const two = (n: number) => String(n).padStart(2, '0');

/** Day/month/year, e.g. 01/12/2026 */
export const formatDate = (iso?: string | null) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()}`;
};

/** Day/month/year and time, e.g. 01/12/2026 14:05 */
export const formatDateTime = (iso?: string | null) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return `${formatDate(iso)} ${two(d.getHours())}:${two(d.getMinutes())}`;
};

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

// ---- "Official Register" UI classes (see index.css for tokens) ----
export const inputClass =
  'w-full min-h-11 border border-rule-strong bg-white px-3 py-2 rounded-lg text-[15px] text-text placeholder:text-text-muted/70 transition-colors duration-150 hover:border-seal focus:outline-none focus:border-ink focus:ring-2 focus:ring-seal/30';
export const labelClass = 'block text-text text-sm font-semibold mb-1.5';
const btnBase =
  'inline-flex items-center justify-center gap-2 min-h-11 px-4 rounded-lg text-sm font-semibold transition-colors duration-200 disabled:opacity-50 disabled:cursor-not-allowed';
export const primaryBtn = `${btnBase} bg-ink text-white hover:bg-ink-hover shadow-sm`;
export const secondaryBtn = `${btnBase} bg-sheet text-ink border border-rule-strong hover:bg-iph-gold-cream hover:border-seal`;
export const dangerBtn = `${btnBase} bg-red-700 text-white hover:bg-red-800`;
export const iconBtn =
  'inline-flex items-center justify-center w-10 h-10 rounded-lg text-text-muted hover:text-ink hover:bg-iph-gold-cream transition-colors duration-150';
export const stampClass = (mailType: string) => `stamp ${mailType === 'INCOMING' ? 'stamp-in' : 'stamp-out'}`;
