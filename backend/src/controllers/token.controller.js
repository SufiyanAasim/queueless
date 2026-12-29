const queueService = require('../services/queue.service');

async function takeToken(req, res) {
  const { service, email, priority, groupSize, patientName, note, answers } = req.body || {};
  const token = await queueService.issueToken({
    service,
    email: email || null,
    priority: priority || 'normal',
    groupSize: groupSize || 1,
    patientName: patientName || null,
    note: note || null,
    answers: answers || null,
  });
  res.status(201).json({ message: 'Token issued successfully.', token: { ...queueService.publicToken(token), patientName: token.patientName } });
}

async function getTokenStatus(req, res) {
  const { id } = req.params;
  const status = await queueService.getTokenStatus(id);
  res.json(status);
}

async function requeueToken(req, res) {
  const { id } = req.params;
  const newToken = await queueService.requeueToken(id);
  res.status(201).json({ message: 'Token re-queued successfully.', token: queueService.publicToken(newToken) });
}

async function delayToken(req, res) {
  const { passed } = await queueService.delayToken(req.params.id);
  res.json({ passed, token: await queueService.getTokenStatus(req.params.id) });
}

async function returnToken(req, res) {
  await queueService.returnToken(req.params.id);
  res.json({ token: await queueService.getTokenStatus(req.params.id) });
}

module.exports = { takeToken, getTokenStatus, requeueToken, delayToken, returnToken };
