const router = require('express').Router();
const asyncHandler = require('../utils/asyncHandler');
const { refs } = require('../config/firebase');
const { currentBranch } = require('../config/branch');
const { openBranches } = require('../services/branch.service');
const { branchFromToken } = require('../middleware/branch');

router.use('/auth',     require('./auth.routes'));
router.use('/tokens',   require('./token.routes'));
router.use('/admin',    require('./admin.routes'));
router.use('/staff',    require('./staff.routes'));
router.use('/assistant', require('./assistant.routes'));
router.use(require('./messaging.routes')); // /conversations, /directory (per-route auth)
router.use(require('./share.routes'));     // /shares (auth), /share/:id (public capability)
router.use(require('./upload.routes'));    // /uploads (auth) — RTDB-backed shared files

router.use('/training', require('./training.routes'));

router.post('/feedback', branchFromToken(req => req.body.tokenId), asyncHandler(require('../controllers/feedback.controller').submitFeedback));

router.get('/config', asyncHandler(async (req, res) => {
  const queueAdminService = require('../services/queueAdmin.service');
  const analyticsService = require('../services/analytics.service');
  const config = require('../config/env');
  const [snap, activeQueues, stats, branches] = await Promise.all([
    refs.appConfig().once('value'),
    queueAdminService.getActiveQueues().catch(() => []),
    analyticsService.getTrafficStats().catch(() => ({})),
    openBranches(),
  ]);
  // The summary settings hold staff email addresses, and this answer is public.
  const { summaryEmails, summaryTime, summarySentOn, ...cfg } = snap.val() || { industry: 'general', orgName: 'QueueLess' };
  // Typical length of one visit, so wait previews follow the real pace.
  const avgServiceSeconds = stats.avgServiceSeconds || config.queue.avgServiceTimeSeconds;
  // Custom queues (admin-defined) take precedence over the static industry
  // profile on the frontend; empty array means "fall back to industry defaults".
  const serviceSeconds = Object.fromEntries(Object.entries(stats.serviceTimes || {}).map(([k, v]) => [k, v.seconds]));
  res.json({ ...cfg, queues: activeQueues, avgServiceSeconds, serviceSeconds, busyHours: analyticsService.busyHours(stats),
    branch: currentBranch(), branches: branches.map(({ id, name }) => ({ id, name })) });
}));

// Public: live announcement (used by display board + customer pages)
router.get('/announcement', asyncHandler(async (req, res) => {
  const snap = await refs.announcement().once('value');
  res.json(snap.val() || null);
}));

// Public: book appointment
router.post('/appointments', asyncHandler(async (req, res) => {
  res.status(201).json(await require('../services/appointment.service').book(req.body));
}));

router.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'queueless-backend', timestamp: new Date().toISOString() });
});

module.exports = router;
