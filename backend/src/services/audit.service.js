/**
 * Audit log (v1.3.5 Phase 5b).
 *
 * Append-only record of sensitive actions (who did what, to which target, when).
 * Fire-and-forget from callers; never throws back into the request path.
 */
const crypto = require('crypto');
const { refs } = require('../config/firebase');
const { MAIN, currentBranch } = require('../config/branch');
const { mayUse } = require('./branch.service');

async function record({ actor, action, target = null, meta = null }) {
  try {
    const id = crypto.randomUUID();
    await refs.auditLog(id).set({
      id,
      actor: actor || 'system',
      action,
      target,
      meta,
      branch: currentBranch(),
      at: Date.now(),
    });
  } catch (err) {
    console.error('[audit] record failed (non-fatal):', err.message);
  }
}

/** The latest actions, in the branches this person may see. */
async function list({ limit = 100, user = null } = {}) {
  const snap = await refs.auditLogs().once('value');
  return Object.values(snap.val() || {})
    .filter(entry => mayUse(user, entry.branch || MAIN))
    .sort((a, b) => b.at - a.at)
    .slice(0, limit);
}

module.exports = { record, list };
