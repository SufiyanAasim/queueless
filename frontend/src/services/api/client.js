import axios from 'axios';
import { setFlash } from '../../utils/flash.js';
import { currentBranch, leaveBranch, MAIN, switchBranch } from '../../utils/branch.js';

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

// Customers can use the site with storage blocked; signing in needs it.
const stored = (key) => { try { return localStorage.getItem(key); } catch { return null; } };

api.interceptors.request.use((config) => {
  const url = config.url || '';
  // Staff routes must always use the staff JWT (it carries the service claim).
  // All other routes use the admin token first, falling back to staff token.
  const isStaffRoute = url.startsWith('/staff/');
  const token = isStaffRoute
    ? stored(STAFF_TOKEN_KEY)
    : (stored(ADMIN_TOKEN_KEY) || stored(STAFF_TOKEN_KEY));
  if (token) config.headers.Authorization = `Bearer ${token}`;
  if (currentBranch() !== MAIN) config.headers['X-Branch'] = currentBranch();
  return config;
});

const staffBranch = () => { try { return JSON.parse(stored(STAFF_USER_KEY) || 'null')?.branch; } catch { return null; } };

// A 401 here means "wrong password", not "your session ended".
const CREDENTIAL_ROUTES = ['/auth/login', '/staff/login', '/staff/login/pin', '/admin/change-password', '/staff/change-password'];

api.interceptors.response.use(
  (res) => res,
  (err) => {
    const url = err.config?.url || '';
    const { code, branches } = err.response?.data || {};
    if (code === 'BRANCH' && currentBranch() !== MAIN && url === '/config') {
      // Staff belong to this branch, so they cannot simply go to another one.
      if (staffBranch() === currentBranch()) {
        [STAFF_TOKEN_KEY, STAFF_USER_KEY].forEach(k => localStorage.removeItem(k));
        setFlash('branch-closed');
        leaveBranch('/staff/login');
      } else leaveBranch();
    }
    // This admin may only use other branches. The server names the open ones.
    if (code === 'BRANCH_DENIED' && branches?.length && !branches.includes(currentBranch())) switchBranch(branches[0]);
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
