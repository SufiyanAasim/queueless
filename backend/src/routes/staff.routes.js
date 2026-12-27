const router = require('express').Router();
const { guardParams } = require('../utils/account');
const rateLimit = require('express-rate-limit');
const asyncHandler = require('../utils/asyncHandler');
const { requireStaff } = require('../middleware/auth');
const controller = require('../controllers/staff.controller');

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Please retry in 15 minutes.' },
});

guardParams(router, 'tokenId');
router.post('/login',     loginLimiter, asyncHandler(controller.login));
router.post('/login/pin', loginLimiter, asyncHandler(controller.loginPin));
router.get('/queue',      requireStaff, asyncHandler(controller.getQueue));
router.post('/queue/call-next',           requireStaff, asyncHandler(controller.callNext));
router.post('/queue/skip/:tokenId',       requireStaff, asyncHandler(controller.skipToken));
router.put('/queue/tokens/:tokenId/note', requireStaff, asyncHandler(controller.setTokenNote));
router.post('/queue/refer/:tokenId',      requireStaff, asyncHandler(controller.referToken));
router.post('/presence',                  requireStaff, asyncHandler(controller.presence));
router.get('/profile',                    requireStaff, asyncHandler(controller.getProfile));
router.put('/profile',                    requireStaff, asyncHandler(controller.updateProfile));
router.post('/change-password',           requireStaff, asyncHandler(controller.changePassword));

module.exports = router;
