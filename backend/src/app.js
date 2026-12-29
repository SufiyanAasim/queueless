const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const { version } = require('../package.json');

const config = require('./config/env');
const routes = require('./routes');
const { branchFromHeader } = require('./middleware/branch');
const { errorHandler, notFound } = require('./middleware/errorHandler');
const { redactUrl } = require('./utils/redact');

// Changes to an existing ticket: running late, or back after a missed call.
const TICKET_CHANGE = /^\/[^/]+\/(late|back)\/?$/;

morgan.token('url', (req) => redactUrl(req.originalUrl || req.url));
morgan.token('referrer', () => '-');

function buildApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(helmet({ referrerPolicy: { policy: 'no-referrer' } }));
  // Answers carry customer details, so no shared cache may keep them.
  app.use('/api/v1', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  app.use(cors({
    origin: config.corsOrigin.split(',').map(s => s.trim()),
    credentials: false,
  }));
  // Messaging endpoints accept small inline attachments, so they get a larger
  // JSON limit; everything else stays tight at 10kb. This scoped parser runs
  // first for /conversations, so the global 10kb parser skips those paths.
  app.use('/api/v1/conversations', express.json({ limit: '512kb' }));
  app.use('/api/v1/uploads', express.json({ limit: '4mb' })); // 2MB file ≈ 2.7MB base64
  app.use(express.json({ limit: '10kb' }));
  app.use(express.urlencoded({ extended: false, limit: '10kb' }));
  // Without a body Express leaves req.body undefined. The controllers read fields from it.
  app.use((req, res, next) => { req.body ??= {}; next(); });

  if (!config.isProduction) app.use(morgan('dev'));
  else app.use(morgan('combined'));

  // Brute-force protection for the login endpoint.
  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many login attempts. Please retry in 15 minutes.' },
  });
  app.use('/api/v1/auth/login', loginLimiter);

  const takeTokenLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    // Only creating tokens is limited. Customers on one shared network all poll
    // their own token status, and must not lock each other out.
    // Changing a ticket needs its own private link and has its own limit.
    skip: (req) => req.method !== 'POST' || TICKET_CHANGE.test(req.path),
    message: { error: 'Slow down - too many token requests from this address.' },
  });
  app.use('/api/v1/tokens', takeTokenLimiter);
  app.use('/api/v1/tokens', rateLimit({
    windowMs: 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => !TICKET_CHANGE.test(req.path),
    message: { error: 'Too many requests from this address. Please wait a minute.' },
  }));

  // Other public write endpoints.
  const publicFormLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests from this address. Please wait a minute.' },
  });
  app.use(['/api/v1/appointments', '/api/v1/feedback'], publicFormLimiter);

  app.use('/api/v1/training', rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests from this address. Please retry in 15 minutes.' },
  }));

  app.get('/', (req, res) => {
    res.json({
      message: 'Welcome to the QueueLess API server.',
      version,
      status: 'active',
    });
  });

  app.use('/api/v1', branchFromHeader, routes);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}

module.exports = buildApp;
