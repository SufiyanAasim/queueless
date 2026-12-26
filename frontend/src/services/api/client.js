import axios from 'axios';
import { setFlash } from '../../utils/flash.js';

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api/v1';

export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 10_000,
  headers: { 'Content-Type': 'application/json' },
});

export const ADMIN_TOKEN_KEY = 'queueless.adminToken';
export const STAFF_TOKEN_KEY = 'queueless.staffToken';
export const ADMIN_USER_KEY = 'queueless.adminUser';
export const STAFF_USER_KEY = 'queueless.staffUser';
// Legacy alias kept for AuthContext compatibility
export const TOKEN_KEY = ADMIN_TOKEN_KEY;

api.interceptors.request.use((config) => {
  const url = config.url || '';
  // Staff routes must always use the staff JWT (it carries the service claim).
  // All other routes use the admin token first, falling back to staff token.
  const isStaffRoute = url.startsWith('/staff/');
  const token = isStaffRoute
    ? localStorage.getItem(STAFF_TOKEN_KEY)
    : (localStorage.getItem(ADMIN_TOKEN_KEY) || localStorage.getItem(STAFF_TOKEN_KEY));
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// A 401 here means "wrong password", not "your session ended".
const CREDENTIAL_ROUTES = ['/auth/login', '/staff/login', '/staff/login/pin', '/admin/change-password', '/staff/change-password'];

api.interceptors.response.use(
  (res) => res,
  (err) => {
    const url = err.config?.url || '';
    const area = url.startsWith('/admin/') ? 'admin' : url.startsWith('/staff/') ? 'staff' : null;
    if (err.response?.status === 401 && area && !CREDENTIAL_ROUTES.includes(url)) {
      // Clear only the session that was refused. Someone signed in as both
      // admin and staff keeps the other one.
      const keys = area === 'staff' ? [STAFF_TOKEN_KEY, STAFF_USER_KEY] : [ADMIN_TOKEN_KEY, ADMIN_USER_KEY];
      keys.forEach(k => localStorage.removeItem(k));
      setFlash('expired');
      // Hard redirect so React state resets cleanly.
      window.location.assign(`/${area}/login`);
    }
    return Promise.reject(err);
  }
);
