import { api, STAFF_TOKEN_KEY } from './client.js';
import { keepNewToken } from './session.js';

// Staff portal (authenticated as a staff member).
export const apiStaffQueue          = () => api.get('/staff/queue').then(r => r.data);
export const apiStaffCallNext       = () => api.post('/staff/queue/call-next', {}).then(r => r.data);
export const apiStaffSkipToken      = (tokenId) => api.post(`/staff/queue/skip/${tokenId}`).then(r => r.data);
// 'finish', 'recall' or 'return', for a ticket at this person's own counter.
export const apiStaffTokenAction    = (action, tokenId) => api.post(`/staff/queue/${action}/${tokenId}`).then(r => r.data);
export const apiStaffSetDesk        = (desk) => api.put('/staff/desk', { desk }).then(r => r.data);
export const apiStaffPinLogin       = (pin) => api.post('/staff/login/pin', { pin }).then(r => r.data);
export const apiStaffPresence       = (online) => api.post('/staff/presence', { online });
export const apiStaffProfile        = () => api.get('/staff/profile').then(r => r.data);
export const apiUpdateStaffProfile  = (data) => api.put('/staff/profile', data).then(r => r.data);
export const apiStaffChangePassword = (currentPassword, newPassword) =>
  api.post('/staff/change-password', { currentPassword, newPassword }).then(keepNewToken(STAFF_TOKEN_KEY));

// Staff administration (admin-managed).
export const apiListStaff       = () => api.get('/admin/staff').then(r => r.data);
export const apiCreateStaff     = (data) => api.post('/admin/staff', data).then(r => r.data);
export const apiDeleteStaff     = (username) => api.delete(`/admin/staff/${username}`).then(r => r.data);
export const apiAssignStaffDesk = (username, desk) => api.put(`/admin/staff/${username}/desk`, { desk }).then(r => r.data);
export const apiAssignStaffQueue = (username, service) => api.put(`/admin/staff/${username}/service`, { service }).then(r => r.data);
