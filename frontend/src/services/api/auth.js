import { api } from './client.js';

export const apiLogin = (u, p) =>
  api.post('/auth/login', { username: u, password: p }).then(r => r.data);

export const apiAdminChangePassword = (currentPassword, newPassword) =>
  api.post('/admin/change-password', { currentPassword, newPassword }).then(r => r.data);
