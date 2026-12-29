# API reference

Base URL: `/api/v1` · Auth: `Authorization: Bearer <JWT>` unless marked
public. Errors return `{ "error": "<message>" }` with a proper status code
(400 validation, 401 unauthenticated, 403 forbidden, 404 not found,
409 conflict, 410 expired, 423 locked, 429 rate-limited).

Auth tiers: **public** · **staff** (staff or any admin tier) ·
**admin** (manager+) · **superadmin**.

## Branches

With several branches, send `X-Branch: <id>` to say which one a request is
about. Without it, the first branch (`main`) is meant. Token ids carry their
branch, so `/tokens/:id` and `/feedback` need no header, and staff always act in
their own branch.

An unknown or closed branch returns 404 with code `BRANCH`. An admin without
access gets 403 with code `BRANCH_DENIED` and `branches`, the ids they may use.

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/admin/branches` | admin | The branches this admin may use, with today's figures |
| POST | `/admin/branches` | admin+ of every branch | `{name, location?, copyFrom?}` |
| PUT | `/admin/branches/:id` | admin+ of every branch | Rename `{name}` |
| PUT | `/admin/branches/:id/archive` | admin+ of every branch | Close or reopen `{archived}`. 409 while people are in line. `main` cannot be closed |
| PUT | `/admin/staff/:username/branch` | admin of both branches | Move `{branch}` |
| PUT | `/admin/admins/:username/branches` | admin+ of every branch | `{branches: [ids]}`, or `null` for all |

## Health & config

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/health` | public | Liveness probe |
| GET | `/config` | public | Org config, `branch` and the open `branches` + active custom queues + live `avgServiceSeconds` and `serviceSeconds` per counter, and `busyHours` (share of the busiest hour, `null` before three days and 30 visits) |
| GET | `/announcement` | public | Current broadcast banner |

## Tokens (customer)

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | `/tokens` | public (rate-limited 10/min) | Issue token — `{service, email?, priority?, groupSize?, patientName?, answers?}`, where `answers` maps a question's id to the answer. 400 with code `ANSWERS` when one is missing or wrong. 423 with code `HOURS`, `FULL` or `CLOSING` when the counter gives out no tokens |
| GET | `/tokens/:id` | public | Live status: position, ETA, queue state. Never the name or the note |
| POST | `/tokens/:id/requeue` | public | Re-issue an expired token (≤ 2 h, once per ticket) |
| POST | `/tokens/:id/late` | public (rate-limited 60/min) | Let up to three waiting people go first → `{passed, token}` (twice per ticket, 409 when nobody is behind) |
| POST | `/tokens/:id/back` | public (rate-limited 60/min) | Return after a missed call with the same number → `{token}` (within 30 min, once per ticket) |
| POST | `/appointments` | public | Book appointment `{name, service, date, timeSlot, answers?}`. 400 when the counter is closed at that time |
| POST | `/feedback` | public | Rate a served token `{tokenId, rating, comment?}` |

## Auth

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | `/auth/login` | public (rate-limited 20/15 min) | Admin login → JWT (8 h) |
| POST | `/staff/login` | public (rate-limited) | Staff login → JWT |
| POST | `/staff/login/pin` | public (rate-limited) | Kiosk PIN login → JWT (12 h) |

## Queue control (admin)

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/admin/queue` | Full live queue state |
| POST | `/admin/queue/call-next` | `{service, staffUsername?, desk?}`. 409 `CHOOSE_DESK` when several desks are serving and none is named |
| POST | `/admin/queue/call-next-priority` | Next priority token across services |
| POST | `/admin/queue/skip/:tokenId` | Mark no-show |
| POST | `/admin/queue/finish/:tokenId` | End a visit without calling anyone |
| POST | `/admin/queue/recall/:tokenId` | Announce the number again |
| POST | `/admin/queue/return/:tokenId` | Bring a missed token back as the next person |
| PUT  | `/admin/staff/:username/desk` | `{desk}`, up to 12 letters or digits, or `null` |
| POST | `/admin/queue/refer/:tokenId` | Transfer to another counter `{toService, reason?}` |
| POST | `/admin/queue/pause` · `/resume` · `/reset` | Global queue control |
| POST | `/admin/queue/pause-service` · `/resume-service` | `{service}` |
| PUT  | `/admin/queue/tokens/:tokenId/note` | Attach note |
| POST | `/admin/auto-mode/start` · `/stop` · GET `/admin/auto-mode` | ML auto-call |
| PUT/DELETE | `/admin/announcement` | Set / clear broadcast |
| GET | `/admin/appointments` | Bookings of the current branch |
| PUT | `/admin/appointments/:id/confirm` · `/cancel` | Confirm or cancel a booking |
| GET | `/admin/feedback` | Ratings and comments |

## Custom queues (admin)

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/admin/queues` | List (incl. archived) |
| GET | `/admin/queues/overview` | Live cards: waiting, serving, est. wait |
| POST | `/admin/queues` | Create `{label, prefix?, capacity?, avgServiceSeconds?, workingHours?, openOnHolidays?, questions?}`. `workingHours` is `{open, close, days?}`, and `days` holds exceptions such as `{fri: {open, close}, sun: {closed: true}}`. A question is `{label, type, required?, options?}` with type `text`, `choice` or `yesno` |
| GET/PUT | `/admin/queues/:id` | Fetch / edit |
| PUT | `/admin/queues/:id/enabled` · `/archive` | Toggle / archive |
| DELETE | `/admin/queues/:id` | Delete (blocked while active tokens exist) |
| PUT | `/admin/queues/reorder` | `{orderedIds[]}` |
| GET | `/admin/queues/:id/staff` · `/analytics` | Assigned staff / per-queue stats |

## Staff portal

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/staff/queue` | Live queue state |
| POST | `/staff/queue/call-next` | Call next for assigned service |
| POST | `/staff/queue/skip/:tokenId` · `/finish/:tokenId` · `/recall/:tokenId` · `/return/:tokenId` | No-show, finish, call again, bring back (own counter only) |
| PUT | `/staff/desk` | `{desk}`: where this person sits |
| POST | `/staff/queue/refer/:tokenId` | Transfer `{toService, reason?}` |
| PUT | `/staff/queue/tokens/:tokenId/note` | Attach note |
| POST | `/staff/presence` | Report being at the counter `{online}` |
| GET/PUT | `/staff/profile` · POST `/staff/change-password` | Account |

## Analytics & ML (admin)

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/admin/analytics` | Traffic stats for the last 28 days: peaks, distribution, trend, drop-off |
| GET | `/admin/analytics/staff` | Per-staff performance (Mongo aggregation) |
| GET | `/admin/analytics/export` | Enriched CSV (token #, counter, org name) of the current branch |
| GET | `/admin/predictions` | Wait forecasts, congestion alerts, recommendations |
| GET | `/admin/training` | Retraining status: `{model, cluster, visits, pipeline}`. Each part has its own `state`, so one that is down does not hide the others |
| GET | `/training/events` | For the weekly retraining only, with `TRAINING_KEY` as the bearer token. CSV with event type, counter, time, durations and branch. 404 when no key is set. 10 requests per 15 minutes |
| GET | `/admin/audit` | Append-only audit log (last 200) |

## Accounts & RBAC

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/admin/staff` · POST · DELETE `/admin/staff/:username` | admin | Staff CRUD |
| PUT | `/admin/staff/:username/service` | admin | Assign to queue |
| GET | `/admin/admins` | admin | List admin accounts |
| POST | `/admin/admins` | admin+ | Create `{username, password, displayName?, role: admin\|manager, branches?}` |
| PUT | `/admin/admins/:username/role` | superadmin | Change role |
| DELETE | `/admin/admins/:username` | admin+ | Delete (superadmin protected) |
| GET/PUT | `/admin/profile` · POST `/admin/change-password` | admin | Own account |
| GET/PUT | `/admin/config` | admin | Org settings, including `holidays` (`[{date, name?}]`, max 60), `summaryEmails` (max 5) and `summaryTime`, which `/config` leaves out |
| POST | `/admin/summary/send` | admin | Email today's summary now |

## AI assistant (staff)

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/assistant` (rate-limited 20/min/user) | Ask `{question, history?, conversationId?}` → grounded answer |
| GET/POST | `/assistant/conversations` | List / create saved chats |
| GET/PUT/DELETE | `/assistant/conversations/:id` | Fetch / rename+pin / delete |

## Messaging & notifications (staff)

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/directory` | Team directory (admins + staff, presence) |
| GET/POST | `/conversations` | List / create (direct or group) |
| GET/POST | `/conversations/:id/messages` | History / send `{text?, attachment?≤256 kB}` |
| PUT | `/conversations/:id/read` | Read receipt |
| PUT | `/conversations/:id/messages/:mid/react` | Toggle emoji `{emoji}` |
| GET | `/notifications` | `{items[], unread}` |
| PUT | `/notifications/:id/read` · `/notifications/read-all` | Mark read |

## Sharing & files (staff)

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST/GET | `/shares` · DELETE `/shares/:id` | staff | Capability links (expiring, revocable) |
| GET | `/share/:id` | public | Read-only snapshot (the random id is the secret) |
| POST/GET | `/uploads` | staff | Shared files ≤ 2 MB (images, PDF, CSV, XLSX, DOCX, ZIP) |
| GET/DELETE | `/uploads/:id` | staff | Download / delete (uploader only) |
