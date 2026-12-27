const authService = require('../services/auth.service');
const { resolveSession } = require('../services/session.service');
const asyncHandler = require('../utils/asyncHandler');
const { isAdminTier, atLeast } = require('../config/roles');

/** The signed-in user, or null after answering 401. */
async function authenticate(req, res) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');

  if (scheme !== 'Bearer' || !token) {
    res.status(401).json({ error: 'Missing or malformed Authorization header. Expected: Bearer <token>.' });
    return null;
  }

  let payload;
  try {
    payload = authService.verifyToken(token);
  } catch (err) {
    const reason = err.name === 'TokenExpiredError' ? 'Token expired.' : 'Invalid token.';
    res.status(401).json({ error: reason });
    return null;
  }

  // The account may have been removed, or its password changed, since sign-in.
  const user = await resolveSession(payload);
  if (!user) res.status(401).json({ error: 'This session is no longer valid. Please sign in again.' });
  return user;
}

// Admin area: any admin-tier role (superadmin / admin / manager).
const requireAdmin = asyncHandler(async (req, res, next) => {
  const payload = await authenticate(req, res);
  if (!payload) return;
  if (!isAdminTier(payload.role)) return res.status(403).json({ error: 'Forbidden - admin access required.' });
  req.user = payload;
  next();
});

// Admin-tier OR staff (used for shared features like messaging and the assistant).
const requireStaff = asyncHandler(async (req, res, next) => {
  const payload = await authenticate(req, res);
  if (!payload) return;
  if (!(isAdminTier(payload.role) || payload.role === 'staff')) return res.status(403).json({ error: 'Forbidden.' });
  req.user = payload;
  next();
});

// Require a minimum admin-tier role (e.g. 'admin' for account management,
// 'superadmin' for role changes).
function requireRole(minRole) {
  return asyncHandler(async (req, res, next) => {
    const payload = await authenticate(req, res);
    if (!payload) return;
    if (!isAdminTier(payload.role) || !atLeast(payload.role, minRole)) {
      return res.status(403).json({ error: `Forbidden - ${minRole} role or higher required.` });
    }
    req.user = payload;
    next();
  });
}

module.exports = { requireAdmin, requireStaff, requireRole };
