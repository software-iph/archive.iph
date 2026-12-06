import axios from 'axios';

// Message from the server's { error } response, or a fallback.
export const apiError = (err: unknown, fallback: string): string => {
  if (axios.isAxiosError(err)) {
    const msg = (err.response?.data as any)?.error;
    if (typeof msg === 'string' && msg) return msg;
  }
  return fallback;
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
    const isLoginRequest = error?.config?.url?.includes('/api/auth/login');
    if (error?.response?.status === 401 && !isLoginRequest && localStorage.getItem('token')) {
      logout();
    }
    return Promise.reject(error);
  }
);
