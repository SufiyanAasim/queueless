/**
 * The places an organisation has. Each one keeps its own queues, settings,
 * bookings, feedback and figures. Accounts, messages and files are shared.
 */
const crypto = require('crypto');
const { refs } = require('../config/firebase');
const { MAIN, BRANCH_RE, currentBranch, runInBranch } = require('../config/branch');

const MAX_BRANCHES = 50;
const CACHE_MS = 10 * 1000;
let cache = { at: 0, list: null };

const fail = (statusCode, message, code) => Object.assign(new Error(message), { statusCode, ...(code && { code }) });
const forgetBranches = () => { cache = { at: 0, list: null }; };

/** Every branch, the first one at the top, closed ones included. */
async function listBranches() {
  if (cache.list && Date.now() - cache.at < CACHE_MS) return cache.list;
  const [entries, cfg] = await Promise.all([
    refs.branchList().once('value'),
    runInBranch(MAIN, () => refs.appConfig().once('value')),
  ]);
  const { [MAIN]: first, ...others } = entries.val() || {};
  const list = [
    { id: MAIN, name: first?.name || cfg.val()?.location || 'Main branch', archived: false, createdAt: null },
    ...Object.values(others).map(b => ({ ...b, archived: b.archived === true })).sort((a, b) => a.createdAt - b.createdAt),
  ];
  cache = { at: Date.now(), list };
  return list;
}

const openBranches = async () => (await listBranches()).filter(b => !b.archived);

async function findBranch(id) {
  const branch = (await listBranches()).find(b => b.id === id);
  if (!branch) throw fail(404, 'There is no branch with that name.', 'BRANCH');
  return branch;
}

/** The branch, or an error when it does not exist or has closed. */
async function assertOpen(id) {
  const branch = await findBranch(id);
  if (branch.archived) throw fail(404, 'This branch is closed.', 'BRANCH');
  return branch;
}

/** Runs a job once in every open branch. One that fails does not stop the rest. */
async function forEachBranch(job) {
  for (const { id } of await openBranches()) {
    try {
      await runInBranch(id, job);
    } catch (err) {
      console.error(`[branch] Job failed in "${id}" (non-fatal):`, err.message);
    }
  }
}

/** Accounts without a list may use every branch. */
const mayUse = (account, id) => !Array.isArray(account?.branches) || account.role === 'superadmin' || account.branches.includes(id);

/** Checked branch ids for an account, or null for all of them. */
async function parseAccess(value) {
  if (value === undefined || value === null) return null;
  const ids = Array.isArray(value) ? [...new Set(value)] : [];
  if (!ids.length) throw fail(400, 'Choose at least one branch.');
  const known = await listBranches();
  if (ids.some(id => !known.some(b => b.id === id))) throw fail(400, 'There is no branch with that name.');
  return ids;
}

async function parseName(value, exceptId) {
  const name = typeof value === 'string' ? value.trim() : '';
  if (name.length < 2 || name.length > 50) throw fail(400, 'A branch name needs 2 to 50 characters.');
  if ((await listBranches()).some(b => b.id !== exceptId && b.name.toLowerCase() === name.toLowerCase())) {
    throw fail(409, 'Another branch already has that name.');
  }
  return name;
}

function newId(name, taken) {
  const base = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24).replace(/-+$/, '') || 'branch';
  for (let n = 1; ; n++) {
    const id = n === 1 ? base : `${base}-${n}`;
    if (!taken.includes(id)) return id;
  }
}

/** Opens a branch. `copyFrom` names one whose counters and rules it starts with. */
async function createBranch({ name: rawName, location, copyFrom } = {}) {
  const all = await listBranches();
  if (all.length >= MAX_BRANCHES) throw fail(400, `You can have ${MAX_BRANCHES} branches at most.`);
  const name = await parseName(rawName);
  if (copyFrom) await findBranch(copyFrom);
  const id = newId(name, all.map(b => b.id));

  const source = await runInBranch(copyFrom || currentBranch(), async () => ({
    cfg: (await refs.appConfig().once('value')).val() || {},
    queues: copyFrom ? Object.values((await refs.queues().once('value')).val() || {}).filter(q => !q.archived) : [],
  }));
  const { industry = 'general', orgName = 'QueueLess', priorityRatio, lastTokens, slaMinutes, holidays, displayMessage } = source.cfg;
  const now = Date.now();
  const place = String(location || '').trim().slice(0, 100) || name;
  const settings = {
    industry, orgName, location: place,
    ...(copyFrom && { priorityRatio, lastTokens, slaMinutes, holidays, displayMessage }),
  };
  Object.keys(settings).forEach(k => settings[k] === undefined && delete settings[k]);

  await runInBranch(id, async () => {
    await refs.appConfig().set(settings);
    await Promise.all(source.queues.map((q) => {
      const copy = { ...q, id: crypto.randomUUID(), createdAt: now, updatedAt: now };
      return refs.queueDef(copy.id).set(copy);
    }));
    await require('./queue.service').ensureInitialized();
  });
  // Listed last, so nobody can open a branch that is only half there.
  const entry = { id, name, createdAt: now };
  await refs.branchEntry(id).set(entry);
  forgetBranches();
  return { ...entry, archived: false };
}

async function renameBranch(id, rawName) {
  await findBranch(id);
  const name = await parseName(rawName, id);
  await refs.branchEntry(id).update({ name });
  forgetBranches();
  return { id, name };
}

/** Closes a branch, or opens it again. Its data is kept. */
async function setArchived(id, archived) {
  await findBranch(id);
  if (id === MAIN) throw fail(400, 'The first branch cannot be closed.');
  if (archived) {
    await runInBranch(id, async () => {
      const tokens = Object.values((await refs.tokens().once('value')).val() || {});
      if (tokens.some(t => ['waiting', 'called'].includes(t.status))) {
        throw fail(409, 'People are still in line there. Finish or reset the queue first.');
      }
      await require('./autoMode.service').stopAutoMode();
    });
  }
  await refs.branchEntry(id).update({ archived: archived || null });
  forgetBranches();
  return { id, archived };
}

/** Today at each branch this account may use, side by side. */
async function overview(user) {
  const { buildSummary } = require('./summary.service');
  const [branches, staffSnap] = await Promise.all([listBranches(), refs.staff().once('value')]);
  const staff = Object.values(staffSnap.val() || {});
  return Promise.all(branches.filter(b => mayUse(user, b.id)).map(branch => runInBranch(branch.id, async () => {
    const [today, stateSnap, cfgSnap] = await Promise.all([
      buildSummary(), refs.queueState().once('value'), refs.appConfig().once('value'),
    ]);
    const { issued, served, missed, waiting, averageWaitSeconds, rating } = today;
    return {
      ...branch,
      location: cfgSnap.val()?.location || null,
      paused: stateSnap.val()?.status === 'paused',
      staff: staff.filter(s => (s.branch || MAIN) === branch.id).length,
      today: { issued, served, missed, waiting, averageWaitSeconds, rating },
    };
  })));
}

module.exports = {
  BRANCH_RE, listBranches, openBranches, findBranch, assertOpen, forEachBranch, forgetBranches,
  mayUse, parseAccess, createBranch, renameBranch, setArchived, overview,
};
