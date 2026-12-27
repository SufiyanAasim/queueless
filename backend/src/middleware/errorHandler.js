const config = require('../config/env');
const { redactUrl } = require('../utils/redact');

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  const status = err.statusCode || 500;

  if (status >= 500 || !config.isProduction) {
    console.error(`[error] ${req.method} ${redactUrl(req.originalUrl)} -> ${status}`);
    console.error(err.stack || err.message);
  }

  // Driver and system messages can name hosts and paths; keep them in the log.
  const hidden = config.isProduction && !err.statusCode && status >= 500;
  const payload = { error: hidden ? 'Something went wrong on the server.' : err.message || 'Internal server error.' };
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
