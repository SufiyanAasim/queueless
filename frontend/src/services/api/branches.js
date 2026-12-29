import { api } from './client.js';

export const apiListBranches  = () => api.get('/admin/branches').then(r => r.data);
export const apiCreateBranch  = (data) => api.post('/admin/branches', data).then(r => r.data);
export const apiRenameBranch  = (id, name) => api.put(`/admin/branches/${id}`, { name }).then(r => r.data);
export const apiArchiveBranch = (id, archived) => api.put(`/admin/branches/${id}/archive`, { archived }).then(r => r.data);
export const apiMoveStaff     = (username, branch) => api.put(`/admin/staff/${username}/branch`, { branch }).then(r => r.data);
export const apiSetAdminBranches = (username, branches) => api.put(`/admin/admins/${username}/branches`, { branches }).then(r => r.data);
