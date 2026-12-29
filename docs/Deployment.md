# Deployment

Each module deploys independently. A frontend push never deploys backend
code and vice-versa (CI is path-filtered; hosts use `rootDir`).

## Frontend → Vercel

1. Import the repo → **Root Directory: `frontend`** (required — no root
   `package.json`).
2. Framework: Vite (auto-detected); `frontend/vercel.json` provides SPA
   rewrites.
3. Node 24.12+ (matching `frontend/package.json`).
4. Add all `VITE_*` variables from `frontend/.env.example`, with
   `VITE_API_BASE_URL` pointing at the Render backend
   (e.g. `https://<service>.onrender.com/api/v1`).

Every push to `main` touching `frontend/**` produces a production deploy;
PRs get preview URLs.

## Backend → Render

1. New Web Service → connect repo → **Root Directory: `backend`** (or use
   the `render.yaml` blueprint).
2. Build `npm ci`, start `node src/server.js` (from `render.yaml`).
   Render picks Node from `engines` in `backend/package.json`. A `NODE_VERSION`
   variable in the dashboard wins over it, and must be 22.24 or newer.
3. Set secrets in the dashboard (everything `sync: false`):
   `JWT_SECRET`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `FIREBASE_PROJECT_ID`,
   `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `FIREBASE_DATABASE_URL`,
   `MONGO_URI` (if `ANALYTICS_SINK=mongo`), optional `SMTP_*`, optional
   `AI_PROVIDER`/`AI_API_KEY`.
4. `CORS_ORIGIN` must include the Vercel domain.
5. GitHub Actions triggers the deploy hook after tests pass — set the
   `RENDER_DEPLOY_HOOK` repo secret.

> ⚠️ **Deployment gap:** if the frontend shows `Route not found` for
> `/admin/queues/overview`, `/admin/audit`, `/conversations`, etc., the
> Render service is running an older backend than the frontend expects.
> Redeploy the backend.

## Backend container → GitHub Packages

The production backend image is published to GitHub Container Registry:

```bash
docker pull ghcr.io/sufiyanaasim/queueless:v2.0.0
docker run --env-file backend/.env -p 4000:4000 ghcr.io/sufiyanaasim/queueless:v2.0.0
```

The **Publish GitHub Package** workflow builds `backend/Dockerfile` from the
repository root and publishes a version tag, a commit-SHA tag and the moving
`latest` tag. It runs only when you start it, under **Actions > Publish GitHub
Package**, so do that after each release. The OCI source label links the package
back to this repository.

## Firebase

```bash
cd firebase
firebase login
firebase use <project-id>
firebase deploy --only database          # security rules
firebase deploy --only functions         # optional (needs Blaze for functions)
```

Deploy the rules together with a backend and a frontend that use the public
`queue/board`. Older frontends read `queue/tokens`, which the rules now close.

From v2.0.0 the rules also open the public nodes of every branch. Deploy them
before you add a second branch. They need no new environment variable.

Rules auto-deploy from CI on changes to `firebase/database.rules.json`
(set the `FIREBASE_SERVICE_ACCOUNT` repo secret). The app stays on the
free **Spark** plan — Cloud Storage is intentionally not used.

## Analytics / ML artefact

CI runs the pipeline on `analytics/**` changes. To refresh the trained
model consumed by the backend from your own event log
(`analytics/data/queue_events.csv`):

```bash
cd analytics
python models/train_predictor.py --out ../backend/models/predictions.json
```

Commit the regenerated `backend/models/predictions.json` so production
serves trained predictions (heuristic fallback otherwise).

### Weekly retraining

`.github/workflows/model-retraining.yml` does this by itself every Monday, or
from **Actions > Model Retraining > Run workflow** (tick the dry run to compare
the models only). It asks the backend for the last 180 days of events, trains a
new model, and opens a pull request if that model is at least 1% closer on the
newest visits. Merging deploys it. Reverting the merge brings the old one back.

It changes nothing while there are fewer than 100 finished visits over 5 days,
or fewer than 30 visits since the live model was trained. Visits that auto mode
closed are left out, and the run fails if the data looks broken.

What to set where:

| Where | What | Needed for |
|-------|------|------------|
| MongoDB Atlas | Nothing new. Only the backend connects, so the access list needs only the outbound addresses of Render | |
| GitHub | The secret `TRAINING_KEY`, the variable `BACKEND_URL`, and the pull request permission | Training |
| Render | `TRAINING_KEY`. `MONGO_URI` is already there when `ANALYTICS_SINK=mongo`. `TRAINING_REPO` only in a fork | Training, saving visits, the Model training page |
| Vercel | Nothing new | |

Setup, once:

1. The backend must have `MONGO_URI` set, so that events reach MongoDB.
2. Make a long random key, for example with
   `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
   Add it on Render as `TRAINING_KEY`.
3. In GitHub, under **Settings > Secrets and variables > Actions**, add the same
   key as the **secret** `TRAINING_KEY`, and the address of the backend as the
   **variable** `BACKEND_URL`, such as `https://example.onrender.com`.
4. Under **Settings > Actions > General > Workflow permissions**, tick **Allow
   GitHub Actions to create and approve pull requests**.
5. Run it once with the dry run ticked. The summary says how many finished visits
   it found, and nothing is changed.

The usual checks on these pull requests start after you press **Approve
workflows to run**. The backend tests have already passed with the new model by
then. GitHub pauses scheduled workflows in a public repository after 60 days
without activity; the Actions page has a button to turn them on again.

The key opens one address, `GET /training/events`. It answers with visit times,
counters and branches, and never with names, emails, notes or token numbers. To
turn it off, remove `TRAINING_KEY` on Render. The events are never uploaded.
The model file is as public as the repository: it shows counter names, typical
visit lengths, visit counts and busy hours.

## Environment variables

| Variable | Module | Required | Default | Description |
|----------|--------|----------|---------|-------------|
| `VITE_API_BASE_URL` | frontend | ✅ | — | Backend API base |
| `VITE_FIREBASE_*` (7 keys) | frontend | ✅ | — | Firebase web config (public by design) |
| `PORT` | backend | — | 4000 | Server port |
| `CORS_ORIGIN` | backend | ✅ | — | Comma-separated allowlist |
| `JWT_SECRET` | backend | ✅ | — | ≥ 32 chars |
| `JWT_EXPIRES_IN` | backend | — | 8h | Admin session length |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | backend | ✅ | — | Bootstrap superadmin |
| `FIREBASE_PROJECT_ID` / `FIREBASE_CLIENT_EMAIL` / `FIREBASE_PRIVATE_KEY` / `FIREBASE_DATABASE_URL` | backend | ✅ | — | Admin SDK service account |
| `AVG_SERVICE_TIME_SECONDS` | backend | — | 180 | Wait-estimate fallback |
| `TOKEN_EXPIRY_SECONDS` | backend | — | 3600 | Token TTL |
| `ANALYTICS_SINK` | backend | — | csv | `csv` \| `mongo` |
| `ANALYTICS_CSV_PATH` | backend | — | ../analytics/data/queue_events.csv | Event log path |
| `ANALYTICS_MODEL_PATH` | backend | — | ../analytics/models/predictions.json | Trained artefact |
| `MONGO_URI` | backend | mongo mode | — | Atlas connection string |
| `MONGO_DB` | backend | — | queueless | Atlas database |
| `MONGO_COLLECTION` | backend | — | queue_events | Analytics event collection |
| `MONGO_TOKENS_COLLECTION` | backend | — | tokens | Token lifecycle mirror |
| `TRAINING_REPO` | backend | — | SufiyanAasim/queueless | Public repository whose retraining runs the admin page shows (blank hides them) |
| `TRAINING_KEY` | backend | — | — | At least 32 characters. Lets the weekly retraining fetch its data (blank = closed) |
| `SMTP_HOST` / `SMTP_USER` / `SMTP_PASS` | backend | — | — | Token emails and the daily summary (blank host = disabled) |
| `SMTP_PORT` / `SMTP_FROM` | backend | — | 587 / noreply@queueless.app | Email delivery settings |
| `FRONTEND_URL` | backend | — | http://localhost:5173 | Links in emails/shares |
| `AI_PROVIDER` | backend | — | grounded | grounded \| openai \| groq \| openrouter \| ollama \| gemini |
| `AI_API_KEY` / `AI_MODEL` / `AI_BASE_URL` | backend | LLM mode | — | Provider credentials |

GitHub Actions secrets: `RENDER_DEPLOY_HOOK`, `FIREBASE_SERVICE_ACCOUNT`, and
`TRAINING_KEY` for the weekly retraining. Variable: `BACKEND_URL`.
