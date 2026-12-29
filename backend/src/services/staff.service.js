const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const config = require('../config/env');
const { refs } = require('../config/firebase');
const { MAIN, currentBranch, runInBranch } = require('../config/branch');
const { BUILT_IN_SERVICES } = require('../config/services');
const { assertOpen } = require('./branch.service');
const { isSafeKey, parseUsername, parsePassword } = require('../utils/account');
const { forgetSession, nowInSeconds } = require('./session.service');
const { moveDesk, parseDesk } = require('./queue.service');

const BCRYPT_ROUNDS = 10;
// Staff screens report in every 45 seconds. Two missed reports means offline.
const ONLINE_MS = 100 * 1000;

const signStaff = (account, expiresIn = config.jwt.expiresIn) => jwt.sign(
  { sub: account.username, role: 'staff', service: account.service, displayName: account.displayName },
  config.jwt.secret,
  { expiresIn }
);

const branchOf = (account) => account.branch || MAIN;

/** Someone who works in this branch. An admin of one branch may not touch another's staff. */
async function findHere(username) {
  const account = (await refs.staffMember(username).once('value')).val();
  if (!account || branchOf(account) !== currentBranch()) throw Object.assign(new Error('Staff account not found.'), { statusCode: 404 });
  return account;
}

async function createStaff({ username: rawUsername, password, service: rawService, displayName, pin: rawPin }) {
  const username = parseUsername(rawUsername);
  parsePassword(password);
  const service = String(rawService || '').trim();
  if (!service) throw Object.assign(new Error('Please choose a service for this staff member.'), { statusCode: 400 });
  const pin = rawPin ? String(rawPin) : null;

  const snap = await refs.staffMember(username).once('value');
  if (snap.exists()) {
    const err = new Error('Staff account already exists.');
    err.statusCode = 409;
    throw err;
  }
  if (pin && (!/^\d{4,6}$/.test(pin))) {
    throw Object.assign(new Error('PIN must be 4–6 digits.'), { statusCode: 400 });
  }
  // PIN sign-in has no username, so two people sharing a PIN would both be
  // signed in as whichever account is found first.
  if (pin && await findByPin(pin)) {
    throw Object.assign(new Error('That PIN is already in use. Please choose a different one.'), { statusCode: 409 });
  }
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const pinHash = pin ? await bcrypt.hash(pin, BCRYPT_ROUNDS) : null;
  const record = {
    username,
    passwordHash,
    pinHash,
    displayName: String(displayName || '').trim().slice(0, 50) || username,
    service,
    branch: currentBranch(),
    role: 'staff',
    createdAt: Date.now(),
  };
  await refs.staffMember(username).set(record);
  return { username, displayName: record.displayName, service, role: 'staff', createdAt: record.createdAt, hasPin: !!pin };
}

async function findByPin(pin) {
  const snap = await refs.staff().once('value');
  for (const account of Object.values(snap.val() || {})) {
    if (account.pinHash && await bcrypt.compare(pin, account.pinHash)) return account;
  }
  return null;
}

async function loginByPin(rawPin) {
  const pin = String(rawPin || '');
  if (!/^\d{4,6}$/.test(pin)) {
    throw Object.assign(new Error('Invalid PIN format.'), { statusCode: 400 });
  }
  const account = await findByPin(pin);
  if (!account) throw Object.assign(new Error('Invalid PIN.'), { statusCode: 401 });

  const token = signStaff(account, '12h');
  return {
    token,
    user: { username: account.username, role: 'staff', service: account.service, branch: branchOf(account), desk: account.desk || null, displayName: account.displayName },
  };
}

async function loginStaff(rawUsername, rawPassword) {
  const username = String(rawUsername || '').trim();
  const password = String(rawPassword || '');
  if (!username || !password) {
    throw Object.assign(new Error('Username and password are required.'), { statusCode: 400 });
  }
  const account = isSafeKey(username) ? (await refs.staffMember(username).once('value')).val() : null;

  // Constant-time compare to prevent user enumeration via timing.
  const dummyHash = '$2a$10$abcdefghijklmnopqrstuuW2j7n5p9LK0L1PZmQDqfyV5bKzN6eLm';
  const hash = account?.passwordHash || dummyHash;
  const ok = await bcrypt.compare(password, hash);

  if (!account || !ok) {
    const err = new Error('Invalid username or password.');
    err.statusCode = 401;
    throw err;
  }

  const token = signStaff(account);

  return {
    token,
    expiresIn: config.jwt.expiresIn,
    user: { username, role: 'staff', service: account.service, branch: branchOf(account), desk: account.desk || null, displayName: account.displayName },
  };
}

/** This branch's staff, or everyone in the organisation. */
async function listStaff({ everywhere = false } = {}) {
  const [staffSnap, presenceSnap] = await Promise.all([
    refs.staff().once('value'),
    refs.presence().once('value'),
  ]);
  const all = staffSnap.val() || {};
  const presence = presenceSnap.val() || {};
  return Object.values(all).filter(a => everywhere || branchOf(a) === currentBranch()).map(({ passwordHash, pinHash, sessionsValidFrom, ...rest }) => {
    const seen = presence[rest.username];
    return {
      ...rest,
      hasPin: !!pinHash,
      online: Boolean(seen?.online && Date.now() - seen.lastSeen < ONLINE_MS),
      lastSeen: seen?.lastSeen || null,
    };
  });
}

/** Written here and not by the browser, so nobody can fake who is at work. */
async function setPresence(username, service, online) {
  await refs.presenceMember(username).set({ username, service: service || null, online: Boolean(online), lastSeen: Date.now() });
}

async function deleteStaff(username) {
  await findHere(username);
  await Promise.all([
    refs.staffMember(username).remove(),
    refs.presenceMember(username).remove(),
  ]);
  forgetSession('staff', username);
}

async function assignStaffToQueue(username, service) {
  const svc = String(service || '').trim();
  if (!svc) throw Object.assign(new Error('service is required.'), { statusCode: 400 });
  await findHere(username);
  await refs.staffMember(username).update({ service: svc });
  forgetSession('staff', username);
  return { username, service: svc };
}

/**
 * Sends someone to another branch. They keep their counter when the new branch
 * has one like it, and start at its first counter otherwise.
 */
async function moveStaff(username, branch) {
  await findHere(username);
  await assertOpen(branch);
  const service = await runInBranch(branch, async () => {
    const [queues, cfg] = await Promise.all([refs.queues().once('value'), refs.appConfig().once('value')]);
    const open = Object.values(queues.val() || {}).filter(q => !q.archived && q.enabled !== false).sort((a, b) => a.order - b.order).map(q => q.key);
    const offered = open.length ? open : BUILT_IN_SERVICES[cfg.val()?.industry] || BUILT_IN_SERVICES.general;
    const { service: now } = (await refs.staffMember(username).once('value')).val();
    return offered.includes(now) ? now : offered[0];
  });
  await refs.staffMember(username).update({ branch, service, desk: null });
  forgetSession('staff', username);
  return { username, branch, service };
}

/** The desk this person sits at. Several desks can share one counter's line. */
async function setStaffDesk(username, value) {
  const desk = parseDesk(value);
  await findHere(username);
  await refs.staffMember(username).update({ desk });
  await moveDesk(username, desk);
  return { username, desk };
}

/**
 * The counter and desk this person works at right now. Sign-in tokens carry the service
 * from the moment of login, so a reassignment would otherwise be ignored until
 * the next sign-in. Returns null when the account has been removed.
 */
async function getCurrentPost(username) {
  const account = (await refs.staffMember(username).once('value')).val();
  return account?.service ? { service: account.service, desk: account.desk || null } : null;
}

async function getStaffProfile(username) {
  const snap = await refs.staffMember(username).once('value');
  const a = snap.val();
  if (!a) throw Object.assign(new Error('Account not found.'), { statusCode: 404 });
  return { username: a.username, displayName: a.displayName || a.username, service: a.service, branch: branchOf(a), desk: a.desk || null, role: 'staff', createdAt: a.createdAt };
}

async function updateStaffProfile(username, { displayName }) {
  if (!displayName || !displayName.trim()) throw Object.assign(new Error('Display name is required.'), { statusCode: 400 });
  if (displayName.trim().length > 50) throw Object.assign(new Error('Display name must be 50 characters or less.'), { statusCode: 400 });
  await refs.staffMember(username).update({ displayName: displayName.trim() });
  return { displayName: displayName.trim() };
}

async function changeStaffPassword(username, currentPassword, newPassword) {
  const snap = await refs.staffMember(username).once('value');
  const account = snap.val();
  if (!account) throw Object.assign(new Error('Account not found.'), { statusCode: 404 });
  // 400, not 401: the session is still valid, only the form input is wrong.
  const ok = await bcrypt.compare(String(currentPassword || ''), account.passwordHash);
  if (!ok) throw Object.assign(new Error('Current password is incorrect.'), { statusCode: 400 });
  parsePassword(newPassword, 'New password');
  const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  // Signs out every other device; this one carries on with the new token.
  await refs.staffMember(username).update({ passwordHash, sessionsValidFrom: nowInSeconds() });
  forgetSession('staff', username);
  return signStaff(account);
}

module.exports = { setPresence, createStaff, loginStaff, loginByPin, listStaff, deleteStaff, moveStaff, getStaffProfile, updateStaffProfile, changeStaffPassword, assignStaffToQueue, setStaffDesk, getCurrentPost };
