import { api, ADMIN_TOKEN_KEY } from './client.js';
import { keepNewToken } from './session.js';

export const apiLogin = (u, p) =>
  api.post('/auth/login', { username: u, password: p }).then(r => r.data);

export const apiAdminChangePassword = (currentPassword, newPassword) =>
  api.post('/admin/change-password', { currentPassword, newPassword }).then(keepNewToken(ADMIN_TOKEN_KEY));
