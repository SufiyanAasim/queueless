/**
 * Checks a sign-in token against the account it belongs to.
 *
 * A signed token stays valid until it expires, even after the account is
 * removed, demoted or given a new password. Looking the account up closes that
 * gap. Results are kept for a few seconds so busy screens do not cause a
 * database read per request.
 */
const { refs } = require('../config/firebase');
const { MAIN } = require('../config/branch');
const { isSafeKey } = require('../utils/account');

const CACHE_MS = 10 * 1000;
const cache = new Map();

const keyFor = (role, username) => `${role === 'staff' ? 'staff' : 'admin'}:${username}`;

async function findAccount(role, username) {
  const key = keyFor(role, username);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.account;
  const ref = role === 'staff' ? refs.staffMember(username) : refs.admin(username);
  const account = (await ref.once('value')).val();
  if (cache.size > 1000) cache.clear();
  cache.set(key, { account, at: Date.now() });
  return account;
}

/** The current user for a verified token payload, or null if it no longer counts. */
async function resolveSession(payload) {
  if (!isSafeKey(payload.sub)) return null;
  const account = await findAccount(payload.role, payload.sub);
  if (!account) return null;
  if (account.sessionsValidFrom && payload.iat < account.sessionsValidFrom) return null;
  return payload.role === 'staff'
    ? { ...payload, service: account.service, branch: account.branch || MAIN }
    : { ...payload, role: account.role || 'admin', branches: account.role === 'superadmin' ? null : account.branches || null };
}

/** Forget what is cached for an account that has just changed. */
const forgetSession = (role, username) => cache.delete(keyFor(role, username));

/** Seconds, like the `iat` claim. Tokens issued before this moment stop working. */
const nowInSeconds = () => Math.floor(Date.now() / 1000);

module.exports = { resolveSession, forgetSession, nowInSeconds };
