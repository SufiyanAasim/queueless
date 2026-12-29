# Troubleshooting

## `Route not found: GET /api/v1/admin/queues/overview` (or /audit, /conversations, /notifications, /uploads, /assistant)

The deployed **backend is older than the frontend**. These routes exist
from v1.3.5+; redeploy the Render backend. Verify with:

```bash
curl https://<backend>/                  # → { version: "2.0.0", ... }
```

## AI assistant says "could not reach the operational data"

Same root cause as above — the backend the frontend points at doesn't have
`/assistant`. Redeploy, or point `VITE_API_BASE_URL` at a current backend.

## Backend won't start — `FIREBASE_PRIVATE_KEY` error

Keep the literal `\n` sequences and wrap in double quotes:

```
FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\nMIIE...\n-----END PRIVATE KEY-----\n"
```

## Frontend "Network Error" on API calls

Backend not running / wrong `VITE_API_BASE_URL` in `frontend/.env.local`.
Restart `npm run dev` after editing env files. On Render free tier the
first request after idle takes ~30 s (cold start) — this is expected.

## Firebase real-time data not loading

`VITE_FIREBASE_DATABASE_URL` must match the console URL exactly (including
region suffix). Also deploy the security rules:
`cd firebase && firebase deploy --only database`. Screens fall back to the
API while the live connection is down, so the queue keeps working.

## Everyone sees an empty line after an upgrade to v1.6.5

The public board is built when the backend starts. Redeploy or restart the
backend, then deploy the database rules.

## Another branch does not update live

The database rules are older than v2.0.0 and do not open `branches/<id>/queue`
for reading. Deploy them: `cd firebase && firebase deploy --only database`. The
pages keep asking the API meanwhile, only more slowly.

## A screen shows the wrong branch

Each device remembers its last branch. Open the address with the branch in it,
such as `/display?branch=karachi-clifton`, or change it at the top of a customer
page.

## "Your branch is closed"

An admin closed the branch this person works in. Reopen it under **Branches**, or
switch the account to another branch on the **Staff** page after reopening.

## The display board does not speak

Browsers stay silent until someone touches the page, so click the screen once
after it loads. Voice calls use the voices installed on that device. Without
an Urdu voice the board plays only the chime for Urdu calls. On Windows, look
under Settings, Time & language, Speech for the voices you can add.

## Customers cannot take a token at one counter

The page shows why. **Closed** means it is outside the opening hours of that
queue, **Full** means its capacity is reached, and **No more today** means the
people waiting already fill the time until closing. Change the hours and the
capacity under **Queues**, and the last rule under **Settings**. Hours use
Pakistan time. On a holiday every counter is closed, unless its queue is set to
stay open. The holidays are under **Settings**.

## The kiosk ticket is cut off or opens a print window

Pick the same paper width in the kiosk link and in the printer's own settings,
and set the printer's margins to none. The window goes away when Chrome is
started with `--kiosk-printing`. See
[the admin guide](AdminGuide.md#customer-kiosk-self-service).

## "Choose the desk that is calling"

Several desks are serving at that counter, so a single **Call next** would not
know whose visit to finish. Open the counter in Queue control and use the
button next to the desk.

## The daily summary does not arrive

Settings shows a notice when the server has no `SMTP_HOST`. Otherwise use
**Send today's now** to see the error. On free hosting the server sleeps when
nobody uses it, and a summary due in that time goes out when it wakes on the
same day.

## The forecast ignores my `predictions.json`

From v1.6.5 the backend only reads files with `schemaVersion: 2`. Retrain with
`python models/train_predictor.py`.

## The weekly retraining does nothing

Open **Model training** in the admin portal. It shows which part is missing.
For the details, open **Actions > Model Retraining** on GitHub and read the
summary of the run.

- *TRAINING_KEY or BACKEND_URL is not set*: add the secret and the variable.
- *The backend refused the key*: the value on Render and on GitHub differs.
- *The backend has no training export*: `TRAINING_KEY` or `MONGO_URI` is missing on
  Render, or the backend is older than v2.0.0.
- *The backend or its database did not answer*: open the backend's address in a
  browser, then look at **Database cluster** on the Model training page.
- *Training needs 100 over 5 days*: there are too few finished visits so far.
  Visits that auto mode closed do not count.
- *Could not open the pull request*: allow it under **Settings > Actions >
  General > Workflow permissions**.

The setup is in [Deployment](Deployment.md#weekly-retraining).

## npm / vite fails with `Cannot find module 'D:\...\vite.js'` on Windows

The repository path contains `&` or parentheses, which breaks npm's cmd
shims. Move the repo to a plain path, or run tools directly:

```bash
node node_modules/vite/bin/vite.js build
node node_modules/jest/bin/jest.js --runInBand
```

## Analytics charts show services from a different Industry Type

Fixed in v1.4.0 — charts filter to the current Industry Type / custom
queues. If you still see stale entries, hard-refresh so the cached config
(`localStorage.queueless.appConfig`) updates.

## Dark mode: unreadable text on dark cards

Colours are variables in `frontend/src/index.css` that change with the theme.
Use the named classes (`text-ink`, `text-graphite`, `bg-field`) and never a
fixed light or dark colour, and a new component works in both.

## "Session expired" keeps appearing

JWTs last 8 h (admin) / 12 h (kiosk PIN). Adjust `JWT_EXPIRES_IN` in the
backend `.env` if you need longer sessions.

## Tests fail locally

Backend tests mock Firebase — no services needed. Ensure Node 22.24 or newer
and a clean `npm install`. Run verbosely: `npm test -- --verbose`.

## LAN device can't reach the app

Bind Vite to all interfaces (`npm run dev:lan`), use the LAN IP in
`VITE_API_BASE_URL`, and add that origin to backend `CORS_ORIGIN`. See
[Development.md § LAN access](Development.md#lan-access-kiosk--display-board-on-another-device).
