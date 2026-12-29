/**
 * Which branch the current work belongs to.
 *
 * Every request and every background job runs inside one branch, and the
 * database paths follow it, so the services need not pass it along. The first
 * branch is called `main` and keeps its data where it was before there were
 * branches. The others live under `branches/<id>`.
 */
const { AsyncLocalStorage } = require('async_hooks');

const MAIN = 'main';
const BRANCH_RE = /^[a-z0-9-]{1,30}$/;
// A ticket says which branch it belongs to: `<uuid>`, or `<uuid>_<branch>`.
const TOKEN_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:_([a-z0-9-]{1,30}))?$/i;

const context = new AsyncLocalStorage();

const currentBranch = () => context.getStore() || MAIN;
const runInBranch = (id, fn) => context.run(id, fn);

const branchPath = (path) => (currentBranch() === MAIN ? path : `branches/${currentBranch()}/${path}`);

const branchOfToken = (tokenId) => TOKEN_RE.exec(String(tokenId))?.[1] || MAIN;
const withBranch = (uuid) => (currentBranch() === MAIN ? uuid : `${uuid}_${currentBranch()}`);

/** Values kept in memory, one set for each branch. */
function perBranch(create) {
  const kept = new Map();
  return () => {
    const id = currentBranch();
    if (!kept.has(id)) kept.set(id, create());
    return kept.get(id);
  };
}

module.exports = { MAIN, BRANCH_RE, TOKEN_RE, currentBranch, runInBranch, branchPath, branchOfToken, withBranch, perBranch };
