/**
 * Which branch this tab is showing.
 *
 * It is read once, when the page loads. Changing it loads the page again, so
 * nothing from the other branch can stay on the screen. The branch comes from,
 * in this order: the ticket in the address, `?branch=` in the address, this
 * tab, and the last choice on this device.
 */
export const MAIN = 'main';

const KEY = 'queueless.branch';
const ID_RE = /^[a-z0-9-]{1,30}$/;
const TICKET_RE = /^\/(?:token|feedback)\/[0-9a-f-]{36}(?:_([a-z0-9-]{1,30}))?\/?$/i;

/** The branch of a ticket page, or null for any other page. */
export function branchOfPath(pathname) {
  const match = TICKET_RE.exec(pathname);
  return match ? match[1] || MAIN : null;
}

function read(storage) {
  try { return storage().getItem(KEY); } catch { return null; }
}
const tab = () => window.sessionStorage;
const device = () => window.localStorage;

function remember(id, onDevice = true) {
  try { tab().setItem(KEY, id); if (onDevice) device().setItem(KEY, id); } catch { /* storage blocked */ }
}

function start() {
  const ticket = branchOfPath(window.location.pathname);
  // Somebody else's ticket must not change what this device normally shows.
  if (ticket) { remember(ticket, false); return ticket; }
  const linked = new URLSearchParams(window.location.search).get('branch');
  if (linked && ID_RE.test(linked)) { remember(linked); return linked; }
  return [read(tab), read(device)].find(id => id && ID_RE.test(id)) || null;
}

const chosen = start();

/** False until someone picks a branch or follows a link to one. */
export const hasChosenBranch = chosen !== null;
export const currentBranch = () => chosen || MAIN;

/** Where the database keeps something of this branch. */
export const branchPath = (path) => (currentBranch() === MAIN ? path : `branches/${currentBranch()}/${path}`);

/** The same page in another branch. A ticket or a queue only exists in its own. */
function samePage() {
  const { pathname, search } = window.location;
  if (branchOfPath(pathname)) return '/';
  const params = new URLSearchParams(search);
  params.delete('branch');
  const page = /^\/admin\/queues\/(?!new$)/.test(pathname) ? '/admin/queues' : pathname;
  return params.size ? `${page}?${params}` : page;
}

export function switchBranch(id, to = samePage()) {
  remember(id);
  // With storage blocked, only the address can carry the choice.
  if (read(tab) !== id && !branchOfPath(to)) to += `${to.includes('?') ? '&' : '?'}branch=${id}`;
  window.location.replace(to);
}

/** Back to the start when the chosen branch has closed or never existed. */
export function leaveBranch(to = samePage()) {
  try { tab().removeItem(KEY); device().removeItem(KEY); } catch { /* storage blocked */ }
  window.location.replace(to);
}

/** An address for another device. It names the branch once there is more than one. */
export function branchLink(path, cfg) {
  const url = new URL(path, window.location.origin);
  if (cfg.branches?.length > 1) url.searchParams.set('branch', currentBranch());
  return url.href;
}

/** The branches this admin may open. */
export const branchesFor = (user, cfg) => (cfg.branches || []).filter(b => !user?.branches || user.branches.includes(b.id));
