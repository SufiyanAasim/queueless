const bcrypt = require('bcryptjs');
const queueService = require('../services/queue.service');
const queueAdminService = require('../services/queueAdmin.service');
const autoModeService = require('../services/autoMode.service');
const staffService = require('../services/staff.service');
const analyticsService = require('../services/analytics.service');
const predictionService = require('../services/prediction.service');
const trainingService = require('../services/training.service');
const auditService = require('../services/audit.service');
const authService = require('../services/auth.service');
const { forgetSession } = require('../services/session.service');
const { parseUsername, parsePassword } = require('../utils/account');
const { refs } = require('../config/firebase');
const branchService = require('../services/branch.service');
const { isMissed } = require('../services/appointmentMerge.service');
const { localDate, localTime } = require('../utils/localTime');
const config = require('../config/env');

const BCRYPT_ROUNDS = 10;

async function callNext(req, res) {
  const result = await queueService.callNextToken(req.body.service, req.body.staffUsername || req.user.sub, {
    desk: req.body.desk === undefined ? undefined : queueService.parseDesk(req.body.desk),
  });
  res.json(result);
}

async function callNextPriority(req, res) {
  const result = await queueService.callNextPriorityToken(req.body.staffUsername || req.user.sub);
  res.json(result);
}

async function finishToken(req, res) {
  res.json(await queueService.finishToken(req.params.tokenId, req.user.sub));
}

async function recallToken(req, res) {
  res.json(await queueService.recallToken(req.params.tokenId));
}

async function returnToken(req, res) {
  res.json(await queueService.returnToken(req.params.tokenId, { byStaff: true }));
}

async function setStaffDesk(req, res) {
  res.json(await staffService.setStaffDesk(req.params.username, req.body?.desk));
}

async function pause(req, res) {
  await queueService.pauseQueue();
  res.json({ message: 'Queue paused.' });
}

async function resume(req, res) {
  await queueService.resumeQueue();
  res.json({ message: 'Queue resumed.' });
}

async function pauseService(req, res) {
  const { service } = req.body;
  if (!service || typeof service !== 'string' || !service.trim()) {
    throw Object.assign(new Error('service is required.'), { statusCode: 400 });
  }
  await queueService.pauseService(service.trim());
  res.json({ message: `Service "${service.trim()}" paused.` });
}

async function resumeService(req, res) {
  const { service } = req.body;
  if (!service || typeof service !== 'string' || !service.trim()) {
    throw Object.assign(new Error('service is required.'), { statusCode: 400 });
  }
  await queueService.resumeService(service.trim());
  res.json({ message: `Service "${service.trim()}" resumed.` });
}

async function activeQueue(req, res) {
  const data = await queueService.getActiveQueue();
  res.json(data);
}

async function reset(req, res) {
  await autoModeService.stopAutoMode();
  await queueService.resetQueue();
  res.json({ message: 'Queue reset.' });
}

async function getAnalytics(req, res) {
  const data = await analyticsService.getTrafficStats();
  res.json(data);
}

async function exportAnalyticsCsv(req, res) {
  // With the Mongo sink the full history lives there; the local file on a
  // hosted server is wiped on every deploy.
  const csv = config.analytics.sink === 'mongo' ? await analyticsService.exportEventsCsv() : await analyticsService.readEventsFile();
  if (!csv) return res.status(404).json({ error: 'CSV file not found yet.' });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="queue_events.csv"');
  return res.send(csv);
}

async function getStaffMetrics(req, res) {
  const data = await analyticsService.getStaffMetrics();
  res.json(data);
}

async function getPredictions(req, res) {
  const data = await predictionService.getPredictions();
  res.json(data);
}

async function getTraining(req, res) {
  res.json(await trainingService.getTrainingStatus());
}

async function getAuditLog(req, res) {
  res.json(await auditService.list({ limit: 200, user: req.user }));
}

async function startAutoMode(req, res) {
  const { services } = req.body;
  const result = await autoModeService.startAutoMode(services);
  res.json({ message: 'Auto mode started.', ...result });
}

async function stopAutoMode(req, res) {
  await autoModeService.stopAutoMode();
  res.json({ message: 'Auto mode stopped.' });
}

async function getAutoModeStatus(req, res) {
  res.json({ running: autoModeService.isRunning() });
}

async function getAppConfig(req, res) {
  const snap = await refs.appConfig().once('value');
  const { summarySentOn, ...cfg } = snap.val() || { industry: 'general', orgName: 'QueueLess' };
  res.json({ ...cfg, emailReady: Boolean(config.email.host) });
}

async function sendSummary(req, res) {
  const { sentTo } = await require('../services/summary.service').sendSummary();
  res.json({ message: `Summary sent to ${sentTo} ${sentTo === 1 ? 'address' : 'addresses'}.` });
}

const EMAIL_REGEX = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;
const MAX_SUMMARY_EMAILS = 5;

/** Checked addresses without repeats, or null when there are none. */
function readEmails(value) {
  const list = [...new Set((Array.isArray(value) ? value : []).map(e => String(e).trim().toLowerCase()).filter(Boolean))];
  const wrong = list.find(e => e.length > 200 || !EMAIL_REGEX.test(e));
  if (wrong) throw Object.assign(new Error(`"${wrong.slice(0, 60)}" is not an email address.`), { statusCode: 400 });
  if (list.length > MAX_SUMMARY_EMAILS) throw Object.assign(new Error(`The summary can go to ${MAX_SUMMARY_EMAILS} addresses at most.`), { statusCode: 400 });
  return list.length ? list : null;
}

const MAX_HOLIDAYS = 60;

/** Days the whole place is closed, in order and once each, or null. Past ones are dropped. */
function readHolidays(value) {
  const bad = (message) => Object.assign(new Error(message), { statusCode: 400 });
  if (value !== null && !Array.isArray(value)) throw bad('holidays must be a list.');
  const today = localDate();
  const days = new Map();
  for (const h of value || []) {
    const date = String(h?.date || '');
    const real = /^\d{4}-\d{2}-\d{2}$/.test(date) && !isNaN(Date.parse(date)) && new Date(date).toISOString().startsWith(date);
    if (!real) throw bad('Every holiday needs a real date, as YYYY-MM-DD.');
    if (date >= today) days.set(date, { date, name: String(h.name || '').trim().slice(0, 60) || null });
  }
  if (days.size > MAX_HOLIDAYS) throw bad(`You can keep ${MAX_HOLIDAYS} holidays at most.`);
  return days.size ? [...days.values()].sort((a, b) => (a.date < b.date ? -1 : 1)) : null;
}

const VALID_INDUSTRIES = ['general', 'bank', 'medical', 'restaurant'];
const HH_MM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

async function updateAppConfig(req, res) {
  const { industry, orgName, location, slaMinutes, displayMessage, autoResetTime, summaryEmails, summaryTime, priorityRatio, lastTokens, holidays } = req.body;
  if (industry && !VALID_INDUSTRIES.includes(industry)) {
    throw Object.assign(new Error(`Invalid industry. Must be one of: ${VALID_INDUSTRIES.join(', ')}.`), { statusCode: 400 });
  }
  if (slaMinutes !== undefined && slaMinutes !== null) {
    const parsed = parseInt(slaMinutes, 10);
    if (isNaN(parsed) || parsed < 1) {
      throw Object.assign(new Error('slaMinutes must be a positive integer.'), { statusCode: 400 });
    }
  }
  if (autoResetTime !== undefined && autoResetTime !== null) {
    if (!HH_MM_REGEX.test(autoResetTime)) {
      throw Object.assign(new Error('autoResetTime must be in HH:MM format.'), { statusCode: 400 });
    }
  }

  if (summaryTime !== undefined && summaryTime !== null && !HH_MM_REGEX.test(summaryTime)) {
    throw Object.assign(new Error('The summary time must be in HH:MM format.'), { statusCode: 400 });
  }

  if (priorityRatio !== undefined && priorityRatio !== null && !(Number.isInteger(priorityRatio) && priorityRatio >= 1 && priorityRatio <= 10)) {
    throw Object.assign(new Error('Priority turns must be a whole number from 1 to 10.'), { statusCode: 400 });
  }

  const before = summaryTime ? (await refs.appConfig().once('value')).val()?.summaryTime : null;
  const updates = {
    summaryEmails: summaryEmails !== undefined ? readEmails(summaryEmails) : undefined,
    summaryTime: summaryTime !== undefined ? (summaryTime ?? null) : undefined,
    // A time already past today starts tomorrow, not the minute it is saved.
    summarySentOn: summaryTime && summaryTime !== before && summaryTime <= localTime() ? localDate() : undefined,
    priorityRatio,
    holidays: holidays !== undefined ? readHolidays(holidays) : undefined,
    lastTokens: lastTokens !== undefined ? Boolean(lastTokens) : undefined,
    industry: industry ?? undefined,
    orgName: orgName ?? undefined,
    location: location !== undefined ? (location ?? null) : undefined,
    slaMinutes: slaMinutes !== undefined ? (slaMinutes === null ? null : parseInt(slaMinutes, 10)) : undefined,
    displayMessage: displayMessage !== undefined ? (displayMessage?.trim() || null) : undefined,
    autoResetTime: autoResetTime !== undefined ? (autoResetTime ?? null) : undefined,
  };

  Object.keys(updates).forEach(k => updates[k] === undefined && delete updates[k]);

  await refs.appConfig().update(updates);
  branchService.forgetBranches(); // the first branch is named after its city
  const { summarySentOn, ...saved } = updates;
  res.json({ message: 'Config updated.', ...saved });
}

async function getFeedback(req, res) {
  const snap = await refs.feedback().once('value');
  const all = Object.values(snap.val() || {});
  const avgRating = all.length > 0
    ? (all.reduce((s, f) => s + (f.rating || 0), 0) / all.length).toFixed(1)
    : null;
  res.json({ entries: all.sort((a, b) => b.submittedAt - a.submittedAt), avgRating, total: all.length });
}

async function listStaff(req, res) {
  const members = await staffService.listStaff();
  res.json(members);
}

async function createStaff(req, res) {
  const { username, password, service, displayName, pin } = req.body;
  const result = await staffService.createStaff({ username, password, service, displayName, pin });
  res.status(201).json(result);
}

async function removeStaff(req, res) {
  await staffService.deleteStaff(req.params.username);
  auditService.record({ actor: req.user.sub, action: 'staff.deleted', target: req.params.username });
  res.json({ message: 'Staff member removed.' });
}

async function assignStaffQueue(req, res) {
  const { username } = req.params;
  const result = await staffService.assignStaffToQueue(username, req.body?.service);
  res.json({ message: `${username} assigned to "${result.service}".`, ...result });
}

async function moveStaff(req, res) {
  const branch = String(req.body?.branch || '');
  if (!branchService.mayUse(req.user, branch)) throw Object.assign(new Error('Your account has no access to this branch.'), { statusCode: 403 });
  const result = await staffService.moveStaff(req.params.username, branch);
  auditService.record({ actor: req.user.sub, action: 'staff.moved', target: result.username, meta: { to: branch } });
  res.json(result);
}

async function listBranches(req, res) {
  res.json(await branchService.overview(req.user));
}

async function createBranch(req, res) {
  const branch = await branchService.createBranch(req.body);
  auditService.record({ actor: req.user.sub, action: 'branch.created', target: branch.id });
  res.status(201).json(branch);
}

async function renameBranch(req, res) {
  const result = await branchService.renameBranch(req.params.id, req.body?.name);
  auditService.record({ actor: req.user.sub, action: 'branch.renamed', target: result.id, meta: { name: result.name } });
  res.json(result);
}

async function archiveBranch(req, res) {
  const result = await branchService.setArchived(req.params.id, req.body?.archived !== false);
  auditService.record({ actor: req.user.sub, action: result.archived ? 'branch.closed' : 'branch.reopened', target: result.id });
  res.json(result);
}

async function setAdminBranches(req, res) {
  const { username } = req.params;
  if (username === req.user.sub) throw Object.assign(new Error('You cannot change your own access.'), { statusCode: 400 });
  const account = (await refs.admin(username).once('value')).val();
  if (!account) throw Object.assign(new Error(`Admin "${username}" not found.`), { statusCode: 404 });
  if (account.role === 'superadmin') throw Object.assign(new Error('An owner always has access to every branch.'), { statusCode: 400 });
  const branches = await branchService.parseAccess(req.body?.branches);
  await refs.admin(username).update({ branches });
  forgetSession('admin', username);
  auditService.record({ actor: req.user.sub, action: 'admin.branches_changed', target: username, meta: { branches: branches || 'all' } });
  res.json({ username, branches });
}

async function queueStaff(req, res) {
  const queue = await queueAdminService.getQueueOverviewById(req.params.id);
  const members = await staffService.listStaff();
  res.json(members.filter(m => m.service === queue.key));
}

async function queueAnalytics(req, res) {
  const queue = await queueAdminService.getQueueOverviewById(req.params.id);
  const stats = await analyticsService.getTrafficStats();
  res.json({
    key: queue.key,
    label: queue.label,
    waitingCount: queue.waitingCount,
    nowServing: queue.nowServing,
    estimatedWaitSeconds: queue.estimatedWaitSeconds,
    totalIssued: stats.serviceDistribution?.[queue.key] || 0,
    peakHours: stats.peakHoursByService?.[queue.key] || {},
    avgWaitSeconds: stats.avgWaitByService?.[queue.key] ?? null,
  });
}

async function skipToken(req, res) {
  const { tokenId } = req.params;
  const result = await queueService.skipToken(tokenId);
  res.json(result);
}

async function referToken(req, res) {
  const { tokenId } = req.params;
  const { toService, reason, staffUsername } = req.body || {};
  const result = await queueService.referToken(tokenId, {
    toService,
    reason: reason || null,
    byStaff: staffUsername || req.user?.sub || null,
  });
  res.json({ message: `Token #${result.referred.number} referred to "${result.to}".`, ...result });
}

async function changePassword(req, res) {
  const { currentPassword, newPassword } = req.body;
  const token = await authService.changePassword(req.user.sub, currentPassword, newPassword);
  res.json({ message: 'Password updated successfully.', token });
}

async function getProfile(req, res) {
  const profile = await authService.getAdminProfile(req.user.sub);
  res.json(profile);
}

async function updateProfile(req, res) {
  const result = await authService.updateAdminProfile(req.user.sub, req.body);
  res.json({ message: 'Profile updated.', ...result });
}

async function setAnnouncement(req, res) {
  const { message } = req.body;
  if (!message?.trim()) throw Object.assign(new Error('Message is required.'), { statusCode: 400 });
  await refs.announcement().set({ message: message.trim(), createdAt: Date.now() });
  res.json({ message: 'Announcement set.' });
}

async function clearAnnouncement(req, res) {
  await refs.announcement().remove();
  res.json({ message: 'Announcement cleared.' });
}

async function setTokenNote(req, res) {
  const { tokenId } = req.params;
  const { note } = req.body;
  const snap = await refs.token(tokenId).once('value');
  if (!snap.exists()) throw Object.assign(new Error('Token not found.'), { statusCode: 404 });
  await refs.token(tokenId).update({ note: note?.trim() || null });
  res.json({ message: 'Note saved.' });
}

async function listAppointments(req, res) {
  const snap = await refs.appointments().once('value');
  const all = Object.values(snap.val() || {}).sort((a, b) => {
    const da = `${a.date}T${a.timeSlot}`;
    const db2 = `${b.date}T${b.timeSlot}`;
    return da < db2 ? -1 : da > db2 ? 1 : 0;
  });
  // Worked out here, so it is right even when the server slept past the limit.
  res.json(all.map(a => (isMissed(a) ? { ...a, status: 'missed' } : a)));
}

async function cancelAppointment(req, res) {
  const { id } = req.params;
  const snap = await refs.appointment(id).once('value');
  if (!snap.exists()) throw Object.assign(new Error('Appointment not found.'), { statusCode: 404 });
  await refs.appointment(id).update({ status: 'cancelled' });
  res.json({ message: 'Appointment cancelled.' });
}

async function confirmAppointment(req, res) {
  const { id } = req.params;
  const snap = await refs.appointment(id).once('value');
  if (!snap.exists()) throw Object.assign(new Error('Appointment not found.'), { statusCode: 404 });
  await refs.appointment(id).update({ status: 'confirmed' });
  res.json({ message: 'Appointment confirmed.' });
}

// ---- Queue management (custom queues within an Industry Type) ----

async function listQueues(req, res) {
  const queues = await queueAdminService.listQueues({ includeArchived: true });
  res.json(queues);
}

async function queuesOverview(req, res) {
  const overview = await queueAdminService.getQueuesOverview();
  res.json(overview);
}

async function getQueue(req, res) {
  const queue = await queueAdminService.getQueueOverviewById(req.params.id);
  res.json(queue);
}

async function createQueue(req, res) {
  const queue = await queueAdminService.createQueue(req.body || {});
  res.status(201).json({ message: `Queue "${queue.label}" created.`, queue });
}

async function updateQueue(req, res) {
  const queue = await queueAdminService.updateQueue(req.params.id, req.body || {});
  res.json({ message: 'Queue updated.', queue });
}

async function setQueueEnabled(req, res) {
  const result = await queueAdminService.setEnabled(req.params.id, req.body?.enabled);
  res.json({ message: result.enabled ? 'Queue enabled.' : 'Queue disabled.', ...result });
}

async function archiveQueue(req, res) {
  const result = await queueAdminService.archiveQueue(req.params.id);
  res.json({ message: 'Queue archived.', ...result });
}

async function deleteQueue(req, res) {
  const result = await queueAdminService.deleteQueue(req.params.id);
  auditService.record({ actor: req.user.sub, action: 'queue.deleted', target: req.params.id });
  res.json({ message: 'Queue deleted.', ...result });
}

async function reorderQueues(req, res) {
  const result = await queueAdminService.reorderQueues(req.body?.orderedIds);
  res.json({ message: 'Queues reordered.', ...result });
}

async function listAdmins(req, res) {
  const snap = await refs.admins().once('value');
  const all = snap.val() || {};
  const admins = Object.values(all).map(({ username, displayName, role, branches }) => ({
    username,
    displayName: displayName || username,
    role: role || 'admin',
    branches: (role !== 'superadmin' && branches) || null,
  }));
  res.json(admins);
}

async function createAdmin(req, res) {
  const { username, password, displayName, role } = req.body;
  const branches = await branchService.parseAccess(req.body.branches);
  const uname = parseUsername(username);
  parsePassword(password);
  const desiredRole = role || 'admin';
  if (!['admin', 'manager'].includes(desiredRole)) {
    throw Object.assign(new Error('Role must be "admin" or "manager".'), { statusCode: 400 });
  }

  const allSnap = await refs.admins().once('value');
  const existing = allSnap.val() || {};
  if (Object.keys(existing).length >= 10) {
    throw Object.assign(new Error('Maximum of 10 admin accounts allowed.'), { statusCode: 400 });
  }

  if (existing[uname]) {
    throw Object.assign(new Error(`Admin "${uname}" already exists.`), { statusCode: 409 });
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const record = {
    username: uname,
    passwordHash,
    displayName: displayName?.trim() || uname,
    role: desiredRole,
    branches,
    createdAt: Date.now(),
  };
  await refs.admin(uname).set(record);
  auditService.record({ actor: req.user.sub, action: 'admin.created', target: uname, meta: { role: desiredRole } });

  res.status(201).json({
    username: record.username,
    displayName: record.displayName,
    role: record.role,
    branches,
    createdAt: record.createdAt,
  });
}

async function deleteAdmin(req, res) {
  const { username } = req.params;
  if (username === req.user.sub) {
    throw Object.assign(new Error('Cannot delete your own admin account.'), { statusCode: 400 });
  }
  const snap = await refs.admin(username).once('value');
  if (!snap.exists()) {
    throw Object.assign(new Error(`Admin "${username}" not found.`), { statusCode: 404 });
  }
  // Only a superadmin may delete another superadmin.
  if (snap.val().role === 'superadmin' && req.user.role !== 'superadmin') {
    throw Object.assign(new Error('Only a superadmin can remove a superadmin account.'), { statusCode: 403 });
  }
  await refs.admin(username).remove();
  forgetSession('admin', username);
  auditService.record({ actor: req.user.sub, action: 'admin.deleted', target: username });
  res.json({ message: `Admin "${username}" deleted.` });
}

async function setAdminRole(req, res) {
  const { username } = req.params;
  const { role } = req.body || {};
  if (!['admin', 'manager', 'superadmin'].includes(role)) {
    throw Object.assign(new Error('Role must be "superadmin", "admin", or "manager".'), { statusCode: 400 });
  }
  if (username === req.user.sub) {
    throw Object.assign(new Error('You cannot change your own role.'), { statusCode: 400 });
  }
  const snap = await refs.admin(username).once('value');
  if (!snap.exists()) {
    throw Object.assign(new Error(`Admin "${username}" not found.`), { statusCode: 404 });
  }
  await refs.admin(username).update({ role, ...(role === 'superadmin' && { branches: null }) });
  forgetSession('admin', username);
  auditService.record({ actor: req.user.sub, action: 'admin.role_changed', target: username, meta: { role } });
  res.json({ username, role });
}

module.exports = {
  moveStaff, listBranches, createBranch, renameBranch, archiveBranch, setAdminBranches,
  finishToken, recallToken, returnToken, setStaffDesk,
  callNext, callNextPriority, pause, resume, activeQueue, reset,
  getAnalytics, exportAnalyticsCsv, getStaffMetrics, getPredictions, getTraining, getAuditLog,
  startAutoMode, stopAutoMode, getAutoModeStatus,
  getAppConfig, updateAppConfig, sendSummary,
  getFeedback,
  listStaff, createStaff, removeStaff, assignStaffQueue,
  skipToken, referToken,
  changePassword,
  getProfile, updateProfile,
  setAnnouncement, clearAnnouncement,
  setTokenNote,
  listAppointments, cancelAppointment, confirmAppointment,
  pauseService, resumeService,
  listAdmins, createAdmin, deleteAdmin, setAdminRole,
  queueStaff, queueAnalytics,
  listQueues, queuesOverview, getQueue, createQueue, updateQueue,
  setQueueEnabled, archiveQueue, deleteQueue, reorderQueues,
};
