const asyncHandler = require('../utils/asyncHandler');
const { MAIN, branchOfToken, currentBranch, runInBranch } = require('../config/branch');
const { assertOpen } = require('../services/branch.service');

async function enter(id, next) {
  if (id === currentBranch()) return next();
  if (id !== MAIN) await assertOpen(id);
  return runInBranch(id, next);
}

/** The branch a page is showing, sent as X-Branch. Without it, the first one. */
const branchFromHeader = asyncHandler((req, res, next) => enter(req.get('X-Branch') || MAIN, next));

/** A ticket is always handled in its own branch, whatever the page says. */
const branchFromToken = (read) => asyncHandler((req, res, next) => enter(branchOfToken(read(req)), next));

module.exports = { branchFromHeader, branchFromToken };
