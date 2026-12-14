import axios from 'axios';
import { lang } from './i18n';

// The server answers in the interface language where it can.
axios.defaults.headers.common['X-Lang'] = lang;

// Message from the server's { error } response, or a fallback.
export const apiError = (err: unknown, fallback: string): string => {
  if (axios.isAxiosError(err)) {
    const msg = (err.response?.data as any)?.error;
    if (typeof msg === 'string' && msg) return msg;
  }
  return fallback;
};

export type StoredUser = {
  id: number;
  name: string | null;
  email: string;
  role: string;
  via?: string;
  canCode?: boolean;
  // Document Control (مراقبة الوثائق) reviews every new code's document.
  documentControl?: boolean;
};

export const currentUser = (): StoredUser | null => {
  try { return JSON.parse(localStorage.getItem('user') || 'null'); } catch { return null; }
};

/** Where a signed-in person starts: the coding dashboard if they generate codes, otherwise the archive. */
export const homePath = (user = currentUser()) => (user?.canCode ? '/codes' : '/archive');

/**
 * Save a new session (password, authenticator or Microsoft sign-in), then ask the server
 * whether this person may use the coding system, and open the right start page.
 */
export const finishSignIn = async (data: { token: string; user: any }) => {
  localStorage.setItem('token', data.token);
  let user: StoredUser = { ...data.user };
  try {
    const me = await axios.get('/api/users/me', { headers: { Authorization: `Bearer ${data.token}` } });
    user = { ...user, canCode: !!me.data?.canCode, documentControl: !!me.data?.documentControl };
  } catch {
    user = { ...user, canCode: user.role === 'ADMIN' };
  }
  localStorage.setItem('user', JSON.stringify(user));
  window.location.href = homePath(user);
};

export const logout = () => {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  window.location.href = '/login';
};

// When the session expires or the account is removed, send the user back to the login page.
axios.interceptors.response.use(
  response => response,
  error => {
    const url: string = error?.config?.url || '';
    const isAuthStep = url.includes('/api/auth/login') || url.includes('/api/auth/mfa') || url.includes('/api/auth/microsoft');
    if (error?.response?.status === 401 && !isAuthStep && localStorage.getItem('token')) {
      logout();
    }
    return Promise.reject(error);
  }
);
