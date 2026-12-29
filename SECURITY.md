# Security Policy

## Supported versions

| Version | Supported |
|---------|-----------|
| 2.0.x   | ✅        |
| 1.9.x   | ✅        |
| 1.8.x   | ✅        |
| 1.7.x   | ✅        |
| 1.6.x   | ✅        |
| 1.5.x   | ✅        |
| 1.4.x   | ⚠️ Critical fixes only |
| < 1.4   | ❌        |

## Reporting a vulnerability

**Please do not open public issues for security vulnerabilities.**

Report privately via either channel:

- GitHub: [Private vulnerability report](https://github.com/SufiyanAasim/queueless/security/advisories/new)
- Email: <sufiyanaasim@outlook.com> with subject `SECURITY: QueueLess`

Include: affected area (frontend / backend / Firebase rules / CI), steps to
reproduce, impact assessment, and any suggested fix. You can expect an
acknowledgement within 72 hours and a status update within 7 days.

## Scope

In scope:

- Authentication / authorization bypass (JWT, RBAC roles, membership checks)
- Firebase security-rule weaknesses (data readable/writable that should not be)
- Injection (NoSQL, XSS, header), rate-limit bypass, CSRF
- Secrets exposure in code, builds, or CI logs

Out of scope:

- Denial of service against the free-tier hosting itself
- Issues requiring physical access to a kiosk device
- Social engineering

## Security design notes

- Browsers cannot write to Firebase RTDB; every write goes through the
  Express API using the Admin SDK.
- Browsers can read only the queue state, the public board, the notice and
  content-free signals, in every branch. Names, notes, emails and ticket ids are not among them.
- A ticket link is a secret: it is kept out of logs, referrers and analytics.
- Every signed-in request checks that the account still exists and still has
  its role. Changing a password ends all other sessions.
- Staff can only act in their own branch, and an admin only in the branches they
  were given. The server checks this on every request, whatever branch the
  browser asks for.
- Message, notification, and file **content** is served only via the API
  after server-side membership checks; RTDB carries content-free
  "signal" nodes for real-time refresh.
- Passwords and PINs are bcrypt-hashed; login and token issuance are
  rate-limited; the AI assistant is rate-limited per user.
- The weekly model training runs on GitHub without access to the database. The
  backend gives it visit times only, for a key that opens nothing else.
- Sensitive admin actions are recorded in an append-only audit log.
