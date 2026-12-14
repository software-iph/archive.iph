import axios from 'axios';
import { t } from '../../i18n';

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
  confidential?: boolean; // seen only by the requester, the approver and the main admin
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
  // Only in the main admin's list:
  departments?: { id: number; name: string; shortcut: string }[];
  publishTGroups?: { id: number; value: number; name: string }[];
  documentControl?: boolean;
  folderPermissions?: FolderGrant[];
  ownedFolders?: { id: number; name: string }[];
};

export type FolderGrant = { folderId: number; canView: boolean; canAdd: boolean; canEdit: boolean; canDelete: boolean };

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

export const MAIL_TYPE_LABEL: Record<string, string> = { INCOMING: t('وارد', 'Incoming'), OUTGOING: t('صادر', 'Outgoing') };

export const ACTION_LABEL: Record<string, string> = {
  LOGIN: t('تسجيل دخول', 'Sign-in'),
  LOGIN_LOCKED: t('إيقاف الدخول بعد محاولات خاطئة', 'Sign-in locked after failed attempts'),
  RECORDS_EXPORT: t('تصدير إلى Excel', 'Export to Excel'),
  MFA_ENABLE: t('تفعيل التحقق بخطوتين', 'Two-step sign-in turned on'),
  MFA_RESET: t('إعادة ضبط التحقق بخطوتين', 'Two-step sign-in reset'),
  FOLDER_CREATE: t('إنشاء مجلد', 'Create folder'),
  FOLDER_RENAME: t('إعادة تسمية مجلد', 'Rename folder'),
  FOLDER_OWNER_CHANGE: t('تغيير مالك المجلد', 'Change folder owner'),
  FOLDER_DELETE: t('حذف مجلد', 'Delete folder'),
  PERMISSION_SET: t('منح / تعديل صلاحية', 'Grant / change permission'),
  PERMISSION_REMOVE: t('إلغاء صلاحية', 'Remove permission'),
  USER_CREATE: t('إنشاء مستخدم', 'Create user'),
  USER_INVITE: t('إرسال دعوة بالبريد', 'Send email invitation'),
  USER_UPDATE: t('تعديل مستخدم', 'Edit user'),
  USER_DISABLE: t('إيقاف مستخدم', 'Disable user'),
  USER_ENABLE: t('تفعيل مستخدم', 'Enable user'),
  USER_DELETE: t('حذف مستخدم', 'Delete user'),
  CODE_REQUEST: t('طلب رمز للاعتماد', 'Code requested for approval'),
  CODE_APPROVE: t('اعتماد طلب رمز', 'Code request approved'),
  CODE_REJECT: t('رفض طلب رمز', 'Code request rejected'),
  CODE_REQUEST_CANCEL: t('سحب طلب رمز', 'Code request withdrawn'),
  TEMPLATE_SET: t('رفع قالب Word', 'Word template uploaded'),
  TEMPLATE_RESET: t('إرجاع القالب الافتراضي', 'Template reset to default'),
  CODING_IMPORT: t('نقل بيانات نظام الترميز', 'Coding system data import'),
  RECORD_CREATE: t('إضافة سجل', 'Add record'),
  RECORD_UPDATE: t('تعديل سجل', 'Edit record'),
  RECORD_DELETE: t('حذف سجل', 'Delete record'),
  FILE_UPLOAD: t('رفع ملف', 'Upload file'),
  FILE_DELETE: t('حذف ملف', 'Delete file'),
  FILE_VIEW: t('عرض ملف', 'View file'),
  FILE_DOWNLOAD: t('تنزيل ملف', 'Download file'),
};

export const FIELD_LABEL: Record<string, string> = {
  mailType: t('نوع البريد', 'Mail type'),
  party: t('الجهة', 'Party'),
  referenceNumber: t('الرقم الإشاري', 'Reference no.'),
  subject: t('الموضوع', 'Subject'),
  notes: t('ملاحظات', 'Notes'),
  letterDate: t('تاريخ الرسالة', 'Letter date'),
  recipientName: t('اسم المستلم', 'Recipient'),
  documentInfo: t('الوثيقة', 'Document'),
  fileName: t('اسم الملف', 'File name'),
  folderId: t('المجلد', 'Folder'),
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
// Same controls as the coding pages: one button and field style across the system.
export const inputClass = 'field';
export const labelClass = 'label';
export const primaryBtn = 'btn btn-primary';
export const secondaryBtn = 'btn btn-quiet';
export const dangerBtn = 'btn btn-danger';
export const iconBtn = 'icon-btn';
export const stampClass = (mailType: string) => `stamp ${mailType === 'INCOMING' ? 'stamp-in' : 'stamp-out'}`;
