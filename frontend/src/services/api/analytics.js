import { api } from './client.js';

export const apiAnalytics    = () => api.get('/admin/analytics').then(r => r.data);
export const apiExportEvents = () => api.get('/admin/analytics/export', { responseType: 'blob', timeout: 60_000 }).then(r => r.data);
export const apiStaffMetrics = () => api.get('/admin/analytics/staff').then(r => r.data);
export const apiFeedback     = () => api.get('/admin/feedback').then(r => r.data);

// Predictive insights (queue-load forecast + explainable recommendations).
export const apiPredictions = () => api.get('/admin/predictions').then(r => r.data);

// Weekly model retraining: cluster, data, last runs and the model in use.
export const apiTraining = () => api.get('/admin/training', { timeout: 20_000 }).then(r => r.data);
