const staffService = require('../services/staff.service');
const queueService = require('../services/queue.service');
const { refs } = require('../config/firebase');

async function login(req, res) {
  const { username, password } = req.body;
  const result = await staffService.loginStaff(username, password);
  res.json(result);
}

async function loginPin(req, res) {
  const { pin } = req.body;
  const result = await staffService.loginByPin(pin);
  res.json(result);
}

async function getQueue(req, res) {
  const data = await queueService.getActiveQueue();
  res.json(data);
}

/** Where the signed-in person works now; throws if the account is gone. */
async function currentPost(user) {
  if (user.role !== 'staff') return { service: user.service || null };
  const post = await staffService.getCurrentPost(user.sub);
  if (!post) {
    throw Object.assign(new Error('This staff account is no longer active at any counter.'), { statusCode: 403 });
  }
  return post;
}

async function callNext(req, res) {
  const { service, desk } = await currentPost(req.user);
  if (!service) {
    return res.status(400).json({ error: 'No service assigned to this account.' });
  }
  const result = await queueService.callNextToken(service, req.user.sub, { desk });
  res.json(result);
}

/** Staff may only change tokens at their own counter. Admins may change any. */
async function assertOwnCounter(user, tokenId) {
  if (user.role !== 'staff') return;
  const { service } = await currentPost(user);
  const token = (await refs.token(tokenId).once('value')).val();
  if (token && token.service !== service) {
    throw Object.assign(new Error('This token belongs to another counter.'), { statusCode: 403 });
  }
}

async function skipToken(req, res) {
  const { tokenId } = req.params;
  await assertOwnCounter(req.user, tokenId);
  res.json(await queueService.skipToken(tokenId));
}

async function finishToken(req, res) {
  await assertOwnCounter(req.user, req.params.tokenId);
  res.json(await queueService.finishToken(req.params.tokenId, req.user.sub));
}

async function recallToken(req, res) {
  await assertOwnCounter(req.user, req.params.tokenId);
  res.json(await queueService.recallToken(req.params.tokenId));
}

async function returnToken(req, res) {
  await assertOwnCounter(req.user, req.params.tokenId);
  res.json(await queueService.returnToken(req.params.tokenId, { byStaff: true }));
}

async function setDesk(req, res) {
  res.json(await staffService.setStaffDesk(req.user.sub, req.body?.desk));
}

async function getProfile(req, res) {
  const profile = await staffService.getStaffProfile(req.user.sub);
  res.json(profile);
}

async function updateProfile(req, res) {
  const result = await staffService.updateStaffProfile(req.user.sub, req.body);
  res.json({ message: 'Profile updated.', ...result });
}

async function changePassword(req, res) {
  const { currentPassword, newPassword } = req.body;
  const token = await staffService.changeStaffPassword(req.user.sub, currentPassword, newPassword);
  res.json({ message: 'Password updated successfully.', token });
}

async function referToken(req, res) {
  const { tokenId } = req.params;
  const { toService, reason } = req.body || {};
  await assertOwnCounter(req.user, tokenId);
  const result = await queueService.referToken(tokenId, {
    toService,
    reason: reason || null,
    byStaff: req.user.sub,
  });
  res.json({ message: `Token #${result.referred.number} referred to "${result.to}".`, ...result });
}

async function setTokenNote(req, res) {
  const { tokenId } = req.params;
  const { note } = req.body;
  await assertOwnCounter(req.user, tokenId);
  const snap = await refs.token(tokenId).once('value');
  if (!snap.exists()) throw Object.assign(new Error('Token not found.'), { statusCode: 404 });
  await refs.token(tokenId).update({ note: note?.trim() || null });
  res.json({ message: 'Note saved.' });
}

async function presence(req, res) {
  await staffService.setPresence(req.user.sub, req.user.service, req.body?.online !== false);
  res.status(204).end();
}

module.exports = { finishToken, recallToken, returnToken, setDesk, presence, login, loginPin, getQueue, callNext, getProfile, updateProfile, changePassword, setTokenNote, referToken, skipToken };
