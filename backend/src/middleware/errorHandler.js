const config = require('../config/env');

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  const status = err.statusCode || 500;

  if (status >= 500 || !config.isProduction) {
    console.error(`[error] ${req.method} ${req.originalUrl} -> ${status}`);
    console.error(err.stack || err.message);
  }

  const payload = { error: err.message || 'Internal server error.' };
  // Domain codes (e.g. PRIORITY_BLOCKING) let the client react to a specific
  // case. Only sent for expected errors, never for driver or system failures.
  if (err.code && err.statusCode && status < 500) payload.code = err.code;
  if (!config.isProduction && status >= 500) payload.stack = err.stack;
  res.status(status).json(payload);
}

function notFound(req, res) {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
}

module.exports = { errorHandler, notFound };
