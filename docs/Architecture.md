# Architecture

QueueLess is a cloud-native monorepo with four independently deployed modules.

## Module map

```
frontend/   React 19 + Vite SPA ──────────▶ Vercel   (static + CDN)
backend/    Node 22 + Express REST API ───▶ Render   (web service)
firebase/   RTDB rules + Cloud Functions ─▶ Firebase (Spark plan)
analytics/  Python pandas + scikit-learn ─▶ CI artifact (predictions.json)
```

## Data flow

```
Customer browser ──REST──▶ Express API ──Admin SDK──▶ Firebase RTDB
        ▲                        │                        │
        └────── onValue (read-only live subscriptions) ◀──┘
                                 │
                                 ├──▶ MongoDB Atlas  (queue_events + tokens mirror)
                                 └──▶ CSV event log  (analytics/data/queue_events.csv)
                                              │
                                              ▼
                                   Python pipeline → predictions.json
                                              │
                                              ▼
                                 backend prediction service (RAG source)
```

- **Firebase RTDB** is the operational store: queue state, tokens, staff,
  admins, custom queues, appointments, config.
- **Browsers cannot write to RTDB at all.** Every write goes through the API.
- **Browsers can read four nodes only**: `queue/state`, `queue/board`,
  `queue/announcement` and `signals`. The board lists active tokens by number,
  with their counter, status, times and place in line. Names, notes, emails and ticket ids
  stay in `queue/tokens`, which only the API reads.
- **The same nodes exist per branch**, under `branches/<id>/…`.
- **MongoDB + CSV** are the analytical event log (dual-write, both optional).

## Branches

The first branch, `main`, keeps the paths at the root of the database. Every
other branch has the same tree under `branches/<id>`, and `branchList` names them
all. `backend/src/config/refs.js` is the one table of paths, split into what a
branch has for itself and what the organisation shares.

A middleware settles the branch of a request and keeps it in an
`AsyncLocalStorage` (`config/branch.js`), so services ask for a path and get the
right one. Jobs on a timer run once per open branch. The branch comes from:

1. the token's id: `<uuid>` in the first branch, `<uuid>_<branch>` elsewhere;
2. the account, for staff;
3. the `X-Branch` header, checked against the account for admins.

Analytics events carry a `branch`. Older events have none and count as `main`.

In the browser the branch is read once when the page loads, and changing it loads
the page again (`frontend/src/utils/branch.js`). No data of the old branch can
stay on the screen.

## Real-time model (no Firebase Auth required)

Content-bearing collections (messages, notifications, shared files, AI
conversations) are **not client-readable**. Clients subscribe to
content-free *signal nodes* (`signals/messages`, `signals/notifications`);
on a bump they refetch through the authenticated API, which enforces
membership/RBAC server-side.

## Backend layering

```
routes → middleware (auth: requireAdmin / requireStaff / requireRole)
       → controllers (thin)
       → services (queue, queueAdmin, messaging, notification, share,
                   upload, prediction, analytics, audit, auth, staff)
       → config (env via Joi, firebase refs, roles)
events/  in-process event bus (token.referred, queue.created, message.sent…)
ai/      AIProvider abstraction (grounded default + OpenAI/Groq/Ollama/
         OpenRouter/Gemini) + RAG retrieval layer
```

The order of the line (`services/line.service.js`) and the opening rules
(`services/availability.service.js`) are pure functions. The frontend repeats
them in `utils/tokens.js` and `utils/availability.js`: change both together.

## RBAC

`superadmin > admin > manager` (admin tier) + `staff`. The bootstrap admin
is auto-promoted to superadmin. `requireRole(min)` guards account/role
management; sensitive actions append to the audit log. Each request checks
that the account still exists and still has its role, so a removed person
loses access within seconds and a new password ends every other session.

## AI assistant

Retrieval-Augmented Generation over verified backend data only (traffic
stats, predictions, queue overview, staff metrics). The default
**grounded provider** answers deterministically with zero external calls;
LLM providers are opt-in via `AI_PROVIDER` and fail over to grounded.
The assistant never fabricates operational figures.

## ML pipeline

`analytics/models/train_predictor.py` learns three things from the event log:
the typical visit per service and local hour, the tokens an hour brings on a
normal day, and upper limits for waits and visits. Gradient boosting is used
for the first only when it beats the typical visit on the newest fifth of the
data. Hours nobody visited are left out rather than guessed.

The result is a compact `predictions.json` (`schemaVersion: 2`). The backend
loads it (mtime-cached, with a copy shipped in `backend/models/`) and blends it
with the last 28 days of live visits, which count for more as they build up.
The shipped copy is trained on simulated visits and says so in its `source`.

`analytics/models/retrain.py` decides whether a new model may replace the live
one. Both guess the newest visits, which neither has seen, and the new one has
to be at least 1% closer. A weekly workflow gets the events from the backend, so
that only the backend needs the database, and proposes the winner as a pull
request ([setup](Deployment.md#weekly-retraining)).

The admin's **Model training** page reads three places, all read-only
(`backend/src/services/training.service.js`): the model file, MongoDB, and
GitHub's public API for the workflow runs. Answers are kept for 15 seconds to 5
minutes. The rules and step names it shares with the scripts and the workflow
are compared by `backend/tests/training.test.js`.

## Free-tier constraints (deliberate)

- Firebase **Spark** plan: no Cloud Storage → shared files live in RTDB,
  bounded at 2 MB/file with strict validation.
- Render free tier: cold starts (~30 s) — the frontend tolerates them.
- All request bodies capped at 10 kB except scoped parsers
  (`/conversations` 512 kB, `/uploads` 4 MB).
