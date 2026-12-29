const router = require('express').Router();
const Joi = require('joi');
const { validate } = require('../middleware/validate');
const asyncHandler = require('../utils/asyncHandler');
const controller = require('../controllers/token.controller');
const { TOKEN_RE } = require('../config/branch');
const { branchFromToken } = require('../middleware/branch');

const takeTokenSchema = Joi.object({
  service: Joi.string().min(1).max(50).default('general'),
  email: Joi.string().email().optional().allow('', null),
  priority: Joi.string().valid('normal', 'priority').default('normal'),
  groupSize: Joi.number().integer().min(1).max(10).default(1),
  patientName: Joi.string().max(100).optional().allow('', null),
  note: Joi.string().max(500).optional().allow('', null),
  // Question id to answer, checked against the counter's own questions.
  answers: Joi.object().pattern(/^[a-z0-9]{4,12}$/, Joi.string().max(200).allow('', null)).max(10).optional().allow(null),
});

const tokenIdParamSchema = Joi.object({
  id: Joi.string().pattern(TOKEN_RE).required(),
});

router.param('id', (req, res, next) => branchFromToken(r => r.params.id)(req, res, next));

router.post('/', validate(takeTokenSchema), asyncHandler(controller.takeToken));
router.get('/:id', validate(tokenIdParamSchema, 'params'), asyncHandler(controller.getTokenStatus));
router.post('/:id/requeue', validate(tokenIdParamSchema, 'params'), asyncHandler(controller.requeueToken));
router.post('/:id/late', validate(tokenIdParamSchema, 'params'), asyncHandler(controller.delayToken));
router.post('/:id/back', validate(tokenIdParamSchema, 'params'), asyncHandler(controller.returnToken));

module.exports = router;
