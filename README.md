<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/queueless-wordmark-dark.svg">
  <img src="docs/images/queueless-wordmark-light.svg" alt="QueueLess logo" width="360">
</picture>

### A cloud-native smart token & queue management system

![Version](https://img.shields.io/badge/version-2.0.0-blue)
[![Container](https://img.shields.io/badge/GHCR-v2.0.0-2496ED?logo=docker&logoColor=white)](https://github.com/users/SufiyanAasim/packages/container/package/queueless)
![Release](https://img.shields.io/badge/release-Atlas%20%E2%80%94%20Reach-8A2BE2)
![License](https://img.shields.io/badge/license-MIT-green)
![Frontend](https://img.shields.io/badge/frontend-React%2019%20%2B%20Vite-61DAFB)
![Backend](https://img.shields.io/badge/backend-Node%2022%20%2B%20Express-339933)
![Realtime](https://img.shields.io/badge/realtime-Firebase%20RTDB-FFCA28)
![Tests](https://img.shields.io/badge/backend%20tests-204%20passing-brightgreen)
![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen)

Replaces paper tokens with a real-time browser experience — customers take a
token from any device, track their live position, and get notified the moment
their number is called. No app download, no accounts for customers.

[Live Demo](https://queueless-beta.vercel.app) · [Changelog](CHANGELOG.md) · [Roadmap](ROADMAP.md) · [Report a Bug](https://github.com/SufiyanAasim/queueless/issues/new/choose)

</div>

---

**Author:** Muhammad Sufiyan Aasim · [@SufiyanAasim](https://github.com/SufiyanAasim)<br>
**Latest release:** v2.0.0 — Atlas _(Reach)_

**Docs:** [Architecture](docs/Architecture.md) · [API](docs/API.md) · [Deployment](docs/Deployment.md) · [Development](docs/Development.md) · [Guides](docs/AdminGuide.md) · [Troubleshooting](docs/Troubleshooting.md) · [Release notes](docs/releases)  
**Community:** [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Support](SUPPORT.md) · [Roadmap](ROADMAP.md) · [Release process](RELEASE.md) · [Code of Conduct](CODE_OF_CONDUCT.md)

QueueLess is a full-stack, cloud-native digital queue management system that replaces paper tokens with a real-time browser experience. Customers take tokens from any device, track their live position, and get notified the moment their number is called — no app download required.

Admins and staff manage the queue from a dedicated portal with a live dashboard, ML-assisted auto mode, granular analytics, and per-service staff portals. Every queue event is dual-written to MongoDB Atlas and a CSV event log, feeding a data mining pipeline that performs wait-time predictions, peak-hour heatmaps, and staffing recommendations.

**v1.3.x introduced the intelligent operational workspace:** admin-defined custom queues, cross-counter token referral, a grounded AI assistant (RAG, never fabricates data), internal team messaging (1:1 + group chat), a notification center, secure sharing with QR codes, shared files, and role-based access control — all on the free Firebase Spark plan (no Cloud Storage / Blaze required).

---

## 📸 Screenshots

<div align="center">

| | |
|:---:|:---:|
| ![Start page](docs/images/screenshots/home.png)<br>**Start page** | ![Live ticket, with running late](docs/images/screenshots/ticket.png)<br>**Live ticket, with running late** |
| ![Staff counter with several desks](docs/images/screenshots/staff.png)<br>**Staff counter with several desks** | ![Choosing a service](docs/images/screenshots/take.png)<br>**Choosing a service** |
| ![Queue control](docs/images/screenshots/queue-control.png)<br>**Queue control** | ![Analytics](docs/images/screenshots/analytics.png)<br>**Analytics** |
| ![Display board with desks and voice calls](docs/images/screenshots/display.png)<br>**Display board with desks and voice calls** | ![Customer pages in Urdu](docs/images/screenshots/urdu.png)<br>**Customer pages in Urdu** |
| ![Model training](docs/images/screenshots/training.png)<br>**Model training** | ![Customer kiosk](docs/images/screenshots/kiosk.png)<br>**Customer kiosk** |

</div>

_Taken with demo data. Model training is from v1.9.0, the kiosk from v1.9.5, the others from v1.8.0._

---

## ✨ Features

### Customer-facing
- **Take a token** — pick a service, request priority if needed (elderly, medical, VIP), and get a token number instantly
- **Group / family token** — select a group size (1–5) when taking a token; hidden for medical industry
- **Wait preview** — see live queue length and estimated wait per service *before* committing
- **Live position tracking** — real-time queue position, ETA, and status powered by Firebase WebSocket
- **Proactive push notifications** — alerted at position 2 ("almost up") and position 1 ("you're next") even in background tabs
- **Token re-queue** — expired tokens can be re-issued within 2 hours without losing your place history
- **Running late** — let the next three people go first and keep your number, up to twice per ticket
- **Back after a missed call** — tap "I am here now" and return with the same number within 30 minutes
- **Usual busy hours** — a normal day hour by hour on the start page, with the quietest time
- **Honest counters** — closed or full counters say so, instead of handing out a token nobody will serve
- **Urdu interface** — every customer page and the display board, mirrored from right to left
- **Customer kiosk** (`/self-service`) — large buttons for a screen at the entrance, with tickets on 80 or 58 mm receipt paper
- **Appointment booking** — pre-book a visit by date, time, and service at `/book`
- **Confetti + sound alert** — browser celebration when your token is called
- **Token history** — all tokens ever taken on this device at `/history`
- **QR code on home page** — scan to join the queue without typing a URL
- **Email tracking link** — optional email with token number and live-tracking link
- **Feedback** — submit a star rating + comment after being served

### Several branches
- **One installation, many places** — every branch has its own queues, settings, display board, staff and reports
- **Side by side** — today's figures of all branches at `/admin/branches`; add, rename, close or reopen one there
- **The right people** — staff work in one branch, and an admin can be limited to some
- **The right line** — customers choose their branch once, and a token's link always opens its own

### Admin portal (`/admin`)
- **Live dashboard** — real-time queue state per service with priority section, waiting list, serving-now card
- **Per-service pause** — pause and resume individual service queues independently; priority tokens always bypass
- **SLA wait alert** — red banner when any service exceeds the configured wait-time target
- **Live announcements** — broadcast a message to the display board and all customer screens instantly
- **Token lookup** — search any token by number, ID, or note; add inline notes from results
- **Call next / skip / no-show** — advance the queue or mark a token expired
- **Priority queue** — priority tokens served first across all service counters; regular queues auto-blocked until cleared
- **Fair turns** — priority customers always first, or one regular customer after every one to five priority ones
- **Hours per weekday and holidays** — a queue can keep other hours on some days, and holidays close the whole place at once
- **Questions per queue** — up to five short questions before a token, with the answers next to the customer's number
- **Opening hours and capacity** — enforced per queue, and tokens can stop once the line fills the time until closing
- **Every desk at a glance** — finish, call again, refer or mark a no-show for each desk at a counter
- **Pause / resume / reset** — full queue control including scheduled daily auto-reset
- **ML Auto Mode** — automatically calls next tokens on a dynamically calculated interval from historical traffic
- **Analytics dashboard** — peak-hour heatmap, hourly bar chart, service distribution, staff performance table, CSV export
- **Detailed report** — full traffic heatmap, drop-off rate, staffing AI suggestions, print to PDF
- **Model training** — database cluster health, progress towards the next retraining, weekly runs and the model in use at `/admin/training`
- **Appointment management** — list, confirm, and cancel customer bookings; confirmed appointments join the priority line at their time
- **Staff management** — create/remove staff, assign services, set PIN for kiosk login, see who is online/offline
- **Admin accounts** — manage up to 10 admin accounts at `/admin/manage`; bcrypt-hashed passwords
- **Feedback viewer** — customer ratings and comments with average score; record verbal feedback manually
- **Settings** — organisation name, city/location, Industry Type, display board message, SLA target, auto-reset time
- **Daily summary email** — tokens, waits, busiest hour and rating sent to up to five addresses; totals only, no customer names
- **Admin profile** — edit display name, change password

### Staff portal (`/staff`)
- **Separate login** — staff authenticate with username + password or PIN via kiosk mode
- **Service-scoped dashboard** — call next for assigned service, skip / no-show current token
- **Several desks, one line** — set your desk or room; every desk calls from the same line without clashing
- **Call again** — repeat a number on the wall, by voice and on the customer's phone
- **Missed calls** — bring someone back as the next person, with the same number
- **Token notes** — attach a short note to any called token (only staff and admins see it)
- **Announcement banner** — live admin broadcasts shown at top of staff view
- **Priority awareness** — alert when priority customers are waiting at other counters
- **Online/offline presence** — admins see who is at their counter
- **Staff kiosk** (`/kiosk`) — fullscreen PIN numpad for shared terminals

### Display board (`/display`)
- Fullscreen TV-optimised view — now-serving token per service, priority section, welcome banner, announcement banner, flash animation on token change, live clock
- **Desk numbers** — which desk or room to walk to, with the other desks on the same line underneath
- **Voice calls** — each number and desk read aloud in English, Urdu or both, with the voices on the device

### Intelligent workspace (v1.3.x)

- **Custom queue management** (`/admin/queues`) — admins create their own queues within an Industry Type with full CRUD: create, edit, enable/disable, archive, **delete (blocked while active tokens exist)**, reorder, capacity, working hours, average service time, token prefix, and **per-queue staff assignment** + analytics. Dedicated Create and Manage screens.
- **Token referral / transfer** — move a live token between counters (e.g. hospital OPD → Eye Specialist); it keeps its number, records a referral trail, is served as priority-tier at the destination, and never auto-expires mid-transfer.
- **AI Assistant** — a floating ✦ button on every screen + a full-screen workspace (`/assistant`). Answers operational questions (longest wait, today's summary, predicted traffic, staffing) using **Retrieval-Augmented Generation over verified backend data** — it never fabricates figures. Pluggable providers (zero-config grounded default + optional OpenAI / Groq / OpenRouter / Ollama / Gemini). Persistent conversation history (pin, rename, delete, export).
- **Predictive insights** — explainable wait-time forecasts, congestion alerts, and recommendations from a trained model artefact (scikit-learn) with rule-based cold-start fallback.
- **Internal messaging** — a **docked 💬 message tray** (bottom-anchored, slide-up, persistent) with **1:1 and group chat for admins & staff**, team directory, emoji reactions, read receipts ("Seen"), and inline attachments (≤256 KB). Real-time without external services.
- **Notification Center** — a header 🔔 with unread badge + a dedicated screen (`/notifications`); driven by an application-wide event bus (token referred, queue created, new message, …).
- **Secure sharing** — share queue snapshots / analytics as **capability links + QR codes** with a printable view (`/share/:id`) and expiry/revoke.
- **Shared files** (`/files`) — drag-and-drop sharing of reports, exports, PDFs, Excel, Word, ZIP (≤2 MB), **stored in RTDB to stay on the free Spark plan** (no Cloud Storage / Blaze).
- **Role-based access control** — **Super Admin > Admin > Manager > Staff**. Managers run operations; only Admins+ manage accounts; only Super Admin changes roles. **Audit log** of sensitive actions at `/admin/audit`.

### Industry profiles

Each Industry Type ships sensible default queues; admins can also add their own under **Queues**.

| Profile | Default queues |
|---|---|
| **General Office** | General Inquiry, Consultation, Transaction, Billing & Payments, Help & Support |
| **Bank / Finance** | New Account, Loan, Foreign Exchange, Card Services, Priority Banking, Locker, General Banking |
| **Medical / Hospital** | OPD, Eye Specialist, Cardiology, Dental, ENT, Dermatology, Orthopedics, Pediatrics, Gynecology, Lab, Pharmacy, Radiology, Emergency (auto-priority) |
| **Restaurant / Dining** | Table 1–2, Table 3–4, Table 5+, Reservation, Takeaway, Bar / Lounge |

---

## 🛠️ Technology Stack

### Frontend

| Technology | Version | Purpose |
|---|---|---|
| React | 19 | UI component framework |
| Vite | 8 | Build tool and dev server |
| React Router DOM | 7 | Client-side routing |
| Tailwind CSS | 4 | Utility-first styling with custom design tokens |
| Firebase JS SDK | 13 | Real-time WebSocket subscriptions for live queue state, the public board, and announcements |
| Axios | 1 | HTTP client with JWT interceptors |
| canvas-confetti | — | Confetti animation on token called |
| qrcode | — | QR code generation |

### Backend

| Technology | Version | Purpose |
|---|---|---|
| Node.js | 22.24+ | JavaScript runtime |
| Express | 5 | REST API framework |
| Firebase Admin SDK | 14 | Realtime Database writes, atomic multi-path updates |
| MongoDB Atlas | via `mongodb` driver | Analytics event store (dual-written with CSV) |
| JSON Web Tokens | — | Admin and staff authentication, role + service claims |
| bcryptjs | — | Password hashing for admin accounts |
| Joi | — | Request validation and environment variable schema |
| express-rate-limit | — | Brute-force protection on PIN and login routes |
| nodemailer | — | Optional token email with tracking link |
| Jest + Supertest | — | Unit and integration tests (204 tests) |
| AI provider layer | — | Pluggable `AIProvider` (grounded default + OpenAI/Groq/OpenRouter/Ollama/Gemini) with RAG over verified data |
| Event bus | Node `EventEmitter` | Application-wide events decoupling queue, messaging, and notification modules |

### Database & Cloud

| Service | Purpose |
|---|---|
| Firebase Realtime Database | Live queue state, tokens, public board, announcements, appointments, admin accounts; custom queues; messaging, notifications & shared files (content via JWT API, real-time via content-free signal nodes) |
| MongoDB Atlas | Persistent analytics event log (`queue_events`) + full per-token lifecycle mirror (`tokens`) |

### Analytics / Data Mining

| Technology | Purpose |
|---|---|
| Python 3.12 | Pipeline language |
| pandas | Data cleaning, preprocessing, aggregation |
| scikit-learn | Linear regression with cyclical hour encoding (R² = 0.826, MAE = 2.16 min on the newest fifth of a simulated fortnight) |
| matplotlib | Chart generation (6 charts in QueueLess editorial style) |
| Jupyter Notebook | Analysis report (auto-generated, fully executed) |
| joblib | Model serialisation |

### DevOps & Hosting

| Service | Purpose |
|---|---|
| Vercel | Frontend hosting, auto-deploy on push to `main`, SPA rewrites |
| Render | Backend hosting, auto-deploy via `render.yaml` |
| Firebase | Realtime Database + Security Rules |
| GitHub Actions | CI — backend tests, frontend build, Firebase rules deploy; weekly model retraining |

---

## 🗂️ Project Structure

> **Note:** unlike a single-app repo (e.g. Metro Navigation System's `src/`),
> QueueLess is a **monorepo of independently deployed modules** — Vercel and
> Render each build from their own root directory (`frontend/`, `backend/`),
> so the deployable modules live at the top level by design. The mapping to
> the conventional `src/ · tests/ · config/` layout is documented in
> [docs/Development.md](docs/Development.md).

```
queueless/
├── backend/                        # Node.js + Express REST API → Render
│   ├── src/
│   │   ├── config/
│   │   │   ├── env.js              # Joi environment validation
│   │   │   ├── branch.js           # The branch of the current request, token ids per branch
│   │   │   ├── refs.js             # Every database path: per branch or shared
│   │   │   └── firebase.js         # Admin SDK init + database refs
│   │   ├── services/
│   │   │   ├── queue.service.js    # Token issuance, call next (regular + priority), skip, expiry,
│   │   │   │                       # per-service pause, re-queue, groupSize, staffUsername attribution
│   │   │   ├── auth.service.js     # Admin login, password change, profile
│   │   │   ├── branch.service.js   # Add, rename, close and compare branches; who may use them
│   │   │   ├── staff.service.js    # Staff CRUD, PIN login, profile
│   │   │   ├── analytics.service.js# Dual-write (MongoDB + CSV), traffic stats, Firebase cross-ref,
│   │   │   │                       # staff performance metrics aggregation
│   │   │   ├── autoMode.service.js # ML-assisted auto-call with dynamic interval
│   │   │   ├── expiry.service.js   # Token expiry sweeper (every 5 min)
│   │   │   ├── scheduler.service.js# Daily auto-reset scheduler (Asia/Karachi TZ, setInterval)
│   │   │   ├── appointmentMerge.service.js # Confirmed appointments → priority tokens at their time
│   │   │   ├── summary.service.js  # The day's totals, sent once a day by email
│   │   │   └── email.service.js    # Nodemailer (optional)
│   │   ├── controllers/
│   │   │   ├── admin.controller.js # Queue control, per-service pause, announcements, appointments,
│   │   │   │                       # notes, admin CRUD, staff metrics, config management
│   │   │   ├── staff.controller.js # Staff queue, notes, profile, password
│   │   │   ├── token.controller.js # Token issuance, status, re-queue
│   │   │   └── feedback.controller.js
│   │   ├── routes/
│   │   │   ├── admin.routes.js     # /admin/* — JWT-protected, admin role
│   │   │   ├── staff.routes.js     # /staff/* — JWT-protected, staff role
│   │   │   ├── token.routes.js     # /tokens/* — public (groupSize, requeue, late)
│   │   │   └── index.js            # /announcement, /appointments — public reads/posts
│   │   ├── middleware/
│   │   │   ├── auth.js             # JWT verification, role + service claim extraction
│   │   │   ├── branch.js           # Settles the branch of a request
│   │   │   ├── validate.js         # Joi request body validation
│   │   │   └── errorHandler.js     # Centralised error responses
│   │   ├── utils/asyncHandler.js
│   │   ├── app.js                  # Express factory (CORS, rate-limit, routes)
│   │   └── server.js               # Entry point, graceful shutdown, scheduler + merge service boot
│   ├── tests/                      # Jest + Supertest
│   ├── .env.example
│   └── package.json
│
├── frontend/                       # React + Vite + Tailwind → Vercel
│   ├── src/
│   │   ├── pages/
│   │   │   ├── Home.jsx            # Landing page, QR code, announcement banner
│   │   │   ├── TakeToken.jsx       # Service selection, wait preview, priority toggle,
│   │   │   │                       # group size selector, per-service pause awareness
│   │   │   ├── BookAppointment.jsx # Appointment booking form (/book)
│   │   │   ├── MyToken.jsx         # Live token tracking, proactive push at pos 2 & 1,
│   │   │   │                       # re-queue button, group badge, confetti, QR code
│   │   │   ├── SelfService.jsx     # Customer kiosk with printed tickets (/self-service)
│   │   │   ├── Lookup.jsx          # Recover token by ID or device storage
│   │   │   ├── Feedback.jsx        # Star rating + comment after served
│   │   │   ├── TokenHistory.jsx    # All tokens taken on this device
│   │   │   ├── Display.jsx         # TV display board — welcome banner, priority section, announcements
│   │   │   ├── AdminLogin.jsx
│   │   │   ├── AdminDashboard.jsx  # Queue control, per-service pause, SLA alert, announcements,
│   │   │   │                       # token lookup, notes, staffUsername attribution
│   │   │   ├── AdminAnalytics.jsx  # Heatmap, bar chart, staff performance table, CSV export
│   │   │   ├── AdminReport.jsx     # Traffic heatmap, hourly bar chart, AI suggestions
│   │   │   ├── AdminTraining.jsx   # Retraining status: cluster, data, runs, model
│   │   │   ├── AdminAppointments.jsx # Appointment list with confirm/cancel
│   │   │   ├── AdminStaff.jsx      # Create/remove staff, live presence, PIN
│   │   │   ├── AdminBranches.jsx   # Branches side by side, add and close
│   │   │   ├── AdminManage.jsx     # Multi-admin account management (up to 10)
│   │   │   ├── AdminFeedback.jsx   # Customer ratings, record verbal feedback
│   │   │   ├── AdminSetup.jsx      # Org name, industry, display message, SLA, auto-reset time
│   │   │   ├── AdminProfile.jsx    # Admin display name, account info
│   │   │   ├── AdminChangePassword.jsx
│   │   │   ├── StaffLogin.jsx
│   │   │   ├── StaffDashboard.jsx  # Service queue, token notes, skip, announcement
│   │   │   ├── StaffProfile.jsx    # Staff display name, account info
│   │   │   ├── StaffChangePassword.jsx
│   │   │   └── StaffKiosk.jsx      # Fullscreen PIN numpad (/kiosk)
│   │   ├── components/
│   │   │   ├── Layout.jsx          # Nav (Dashboard, Analytics, Staff, Admins, Settings),
│   │   │   │                       # ADMIN ▼ dropdown, dark mode toggle
│   │   │   ├── QueueStatusStrip.jsx # Organisation, open or paused, current notice
│   │   │   └── ui.jsx              # Shared building blocks: pages, fields, chips, icons
│   │   ├── context/
│   │   │   ├── AuthContext.jsx     # Admin JWT state + updateUser helper
│   │   │   ├── LanguageContext.jsx # English or Urdu, text direction
│   │   │   ├── StaffContext.jsx    # Staff JWT state + updateStaff helper
│   │   │   └── ThemeContext.jsx    # Dark mode toggle, persisted to localStorage
│   │   ├── hooks/
│   │   │   ├── useQueueState.js    # Firebase live — queue/state, public board, announcements
│   │   │   ├── useAppConfig.js     # Fetches org config (industry, orgName, displayMessage, slaMinutes)
│   │   │   ├── useVoiceCalls.js    # Reads called numbers aloud on the display board
│   │   │   ├── usePresence.js      # Reports staff presence through the API
│   │   │   └── usePushNotification.js
│   │   ├── services/api.js         # Axios client, JWT interceptors, all API calls
│   │   │                           # (apiCallNext/Priority carry staffUsername)
│   │   ├── index.css               # Tailwind theme (colours, fonts, radii) and shared classes
│   │   ├── i18n/ur.js              # Urdu text for the customer pages
│   │   ├── utils/branch.js         # Which branch this tab shows
│   │   ├── utils/industry.js       # 4 industry profiles, getServices(), getServiceLabel()
│   │   └── firebase.js             # Firebase client SDK init
│   ├── vite.config.js
│   ├── vercel.json                 # SPA rewrites (/* → /index.html)
│   └── package.json
│
├── firebase/
│   ├── database.rules.json         # Security rules — public board, state and signals are
│   │                               # readable; everything else is server only
│   ├── firebase.json
│   └── .firebaserc
│
├── analytics/                      # Python data mining pipeline
│   ├── data_collection/
│   │   ├── data_simulator.py       # Synthetic events (bimodal demand, lognormal service)
│   │   ├── csv_writer.py
│   │   └── mongo_writer.py
│   ├── data_cleaning/
│   │   └── preprocess.py           # Raw events → tokens DataFrame, outlier flagging
│   ├── analysis/
│   │   ├── waiting_time.py         # Descriptive stats, grouped views
│   │   ├── peak_hours.py           # Frequency distribution, weekday × hour heatmap
│   │   ├── moving_average.py       # Rolling-average predictor with backtest
│   │   └── linear_regression.py    # sklearn LinearRegression, cyclical hour encoding
│   ├── visualization/
│   │   └── charts.py               # 6 matplotlib charts in QueueLess editorial style
│   ├── notebooks/QueueLess_Analysis.ipynb
│   ├── models/                     # Forecast trainer + serialised regression model (.joblib)
│   ├── data/                       # CSV outputs + chart PNGs
│   ├── requirements.txt
│   ├── run_pipeline.py
│   └── build_notebook.py
│
├── .github/workflows/
│   ├── backend-ci.yml              # Jest tests, then the Render deploy from main
│   ├── frontend-ci.yml             # Vite build verification
│   ├── analytics-ci.yml            # Python pipeline smoke test
│   ├── model-retraining.yml        # Weekly retraining on real visits, proposed as a pull request
│   ├── firebase-rules.yml          # Deploy RTDB rules on rules file change
│   ├── release-consistency.yml     # Versions, codenames and release notes agree
│   └── publish-package.yml         # Backend container image, started by hand
│
├── scripts/                        # Release consistency check, module-branch publisher
├── docs/                           # Guides, API reference, release notes
├── render.yaml                     # Render blueprint (build + start + env schema)
├── LICENSE
└── README.md
```

**New modules in v1.3.x** (not exhaustively expanded above):

```
backend/src/
├── ai/                  # AIProvider abstraction (grounded + LLM), RAG retrieval, assistant + conversation services
├── events/              # Application-wide event bus + subscriber registration
├── services/            # queueAdmin, prediction, training, messaging, notification, share, upload, audit services
├── controllers/         # assistant, messaging, notification, share, upload controllers
├── routes/              # assistant, messaging, share, upload routes
├── config/roles.js      # RBAC role hierarchy
└── models/predictions.json   # Shipped trained ML artefact (free-plan fallback)

frontend/src/
├── components/          # AssistantDock, MessagingDeck, NotificationBell, ShareDialog, QueueForm, LiveTimer, PredictiveInsights, ErrorBoundary
├── pages/               # AdminQueues(+New/+Edit), AdminAudit, AssistantWorkspace, Notifications, ShareView, SharedFiles, Credits
├── services/api/        # Modular API client (client, queue, queues, messaging, notifications, assistant, share, files, …) re-exported by api.js
└── hooks/useQueues.js · utils/queueRegistry.js   # Custom-queue resolution

analytics/models/train_predictor.py   # Typical visits, arrivals and limits → predictions.json
analytics/models/retrain.py           # Weekly retraining: replaces the live model only with a better one
```

---

## 🏗️ Architecture

```
                    ┌──────────────────────────────────────────┐
                    │            React (Vercel)                │
                    │  /           → Home + QR + announcement  │
                    │  /take       → Token + group size + pause │
                    │  /book       → Appointment booking        │
                    │  /token/:id  → Live tracking + re-queue  │
                    │  /display    → TV board + welcome banner  │
                    │  /staff      → Staff dashboard + notes    │
                    │  /kiosk      → PIN numpad                 │
                    │  /admin      → Admin portal               │
                    │  /admin/manage → Multi-admin accounts     │
                    └────────┬──────────────────┬──────────────┘
                             │                  │
              REST /api/v1   │                  │  Firebase WebSocket
              (JWT auth)     │                  │  (onValue — live push)
                             ▼                  ▼
                    ┌──────────────────────────────────────────┐
                    │         Node.js / Express (Render)       │
                    │   — token issuance, group size           │
                    │   — priority + per-service pause engine  │
                    │   — re-queue (2-hour window)             │
                    │   — queue control (call/skip/pause)      │
                    │   — announcement broadcast               │
                    │   — appointment CRUD + auto-merge        │
                    │   — token notes                          │
                    │   — ML auto mode                         │
                    │   — admin + staff auth (JWT + bcrypt)    │
                    │   — token expiry sweeper (5 min)         │
                    │   — daily auto-reset scheduler           │
                    │   — dual-write: MongoDB + CSV            │
                    └────────┬──────────────────┬──────────────┘
                             │                  │
                             ▼                  ▼
        ┌───────────────────────────┐  ┌───────────────────────┐
        │  Firebase Realtime DB     │  │  MongoDB Atlas        │
        │  queue/state              │  │  queue_events         │
        │  queue/tokens             │  │  (staff_username,     │
        │  queue/announcement       │  │   wait durations,     │
        │  appointments/            │  │   service metrics)    │
        │  queue/board (public)     │  │  (CSV fallback)       │
        │  config/                  │  └──────────┬────────────┘
        │  admins/ (bcrypt hashed)  │             │
        └───────────────────────────┘             ▼
                                       ┌───────────────────────┐
                                       │  Python DM pipeline   │
                                       │  pandas + sklearn     │
                                       │  R² 0.826 · MAE 2.16m │
                                       │  6 matplotlib charts  │
                                       └───────────────────────┘
```

### Workspace API (all under `/api/v1`)

The full reference is in [docs/API.md](docs/API.md).

| Module | Endpoints | Auth |
|---|---|---|
| Queues | `GET/POST /admin/queues`, `GET /admin/queues/:id`, `PUT /admin/queues/:id`, `PUT /admin/queues/:id/enabled`, `PUT /admin/queues/:id/archive`, `DELETE /admin/queues/:id`, `PUT /admin/queues/reorder`, `GET /admin/queues/:id/staff`, `GET /admin/queues/:id/analytics` | admin-tier |
| Referral | `POST /admin/queue/refer/:tokenId`, `POST /staff/queue/refer/:tokenId` | admin / staff |
| Predictions | `GET /admin/predictions` | admin-tier |
| AI assistant | `POST /assistant`, `GET/POST /assistant/conversations`, `GET/PUT/DELETE /assistant/conversations/:id` | admin / staff |
| Messaging | `GET /directory`, `GET/POST /conversations`, `GET/POST /conversations/:id/messages`, `PUT /conversations/:id/read`, `PUT /conversations/:id/messages/:mid/react` | admin / staff |
| Notifications | `GET /notifications`, `PUT /notifications/:id/read`, `PUT /notifications/read-all` | admin / staff |
| Sharing | `POST/GET /shares`, `DELETE /shares/:id`, `GET /share/:id` (public capability) | admin / staff |
| Shared files | `POST/GET /uploads`, `GET /uploads/:id`, `DELETE /uploads/:id` | admin / staff |
| Model training | `GET /admin/training` | admin |
|  | `GET /training/events` | `TRAINING_KEY` |
| Branches | `GET/POST /admin/branches`, `PUT /admin/branches/:id`, `PUT /admin/branches/:id/archive`, `PUT /admin/staff/:username/branch`, `PUT /admin/admins/:username/branches` | admin |
| RBAC + audit | `POST /admin/admins` (role), `PUT /admin/admins/:username/role` (superadmin), `GET /admin/audit` | admin / superadmin |

Message, notification, and file **content is served only via the JWT API**; the Realtime Database holds only **content-free signal nodes** (`signals/messages`, `signals/notifications`) that clients subscribe to for real-time refresh — no Firebase Auth required.

---

## 🚀 Getting Started

### Backend

```bash
cd backend
cp .env.example .env
# Fill in: FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY,
#          FIREBASE_DATABASE_URL, JWT_SECRET, ADMIN_USERNAME, ADMIN_PASSWORD
npm install
npm test        # Jest + Supertest
npm run dev     # http://localhost:4000
```

### Frontend

```bash
cd frontend
cp .env.example .env.local
# Fill in: VITE_API_BASE_URL=http://localhost:4000/api/v1
# Fill in all VITE_FIREBASE_* values from Firebase Console > Project Settings
npm install
npm run dev     # http://localhost:5173
```

### Analytics Pipeline

```bash
cd analytics
pip install -r requirements.txt
python run_pipeline.py
# Simulates 4,400+ events → cleans → trains model → generates 6 charts
# If analytics/data/queue_events.csv exists from the live backend, uses real data
```

---

## ☁️ Deployment

### Firebase Rules

```bash
cd firebase
firebase login
firebase deploy --only database
```

### Backend → Render

1. New Web Service → connect this repo → root directory: `backend`
2. Render auto-detects `render.yaml` for build/start commands
3. Add secret environment variables in Render dashboard (see `backend/.env.example`)

### Frontend → Vercel

1. New Project → connect this repo → root directory: `frontend`
2. Framework: Vite (auto-detected) — `frontend/vercel.json` handles SPA rewrites
3. Add all `VITE_*` environment variables from `frontend/.env.example`

---

## 🧠 Cloud Computing Concepts Applied

| Concept | Implementation |
|---|---|
| PaaS hosting | Vercel (frontend CDN + serverless) + Render (backend web service) |
| NoSQL cloud databases | Firebase Realtime Database (operational) + MongoDB Atlas (analytics) |
| Real-time data sync | Firebase `onValue` WebSocket listeners — zero-polling live queue state |
| Dual-write pattern | Every queue event written atomically to MongoDB + CSV for redundancy |
| REST API design | Versioned at `/api/v1/`, role-segregated routes, Joi schema validation |
| Stateless JWT auth | Admin + staff roles, service claim embedded in staff token |
| Role-based access control | `requireAdmin` / `requireStaff` / `requireRole(min)` middleware; **Super Admin > Admin > Manager > Staff** hierarchy; per-admin bcrypt accounts; audit log of sensitive actions |
| AI provider abstraction | `AIProvider` interface with grounded (zero-config) + OpenAI/Groq/OpenRouter/Ollama/Gemini providers, selected via `AI_PROVIDER`; RAG grounding so no operational data is ever fabricated |
| Capability-based sharing | Secure share links (128-bit random ids) + QR codes, served read-only via the API with expiry/revoke |
| Firebase Security Rules | Browsers read only the public board, state, notice and signals; the server does every write |
| Presence detection | Staff screens report through the API every 45 s; silence means offline |
| CI/CD pipelines | GitHub Actions — automated tests, build verification, rules deploy on merge |
| Atomic multi-path updates | Single Firebase `update()` call for consistent token status transitions |
| Event-driven architecture | Queue state changes propagate to all connected clients via Firebase push |
| Scheduled background tasks | `setInterval` auto-reset scheduler and appointment-merge service — no cron daemon required |

## 📊 Data Mining Concepts Applied

| Concept | Implementation |
|---|---|
| Data collection | Backend dual-write + `data_simulator.py` synthetic event generator (bimodal demand, lognormal service times) |
| Data cleaning | `preprocess.py` — type coercion, missing-value handling, outlier flagging, derived feature columns |
| Descriptive statistics | Wait-time mean, median, std, percentiles grouped by service and hour |
| Frequency distribution | Hourly volume bar chart, queue-length histogram |
| Aggregation & grouping | Peak-hour heatmap by service × weekday × hour; staff performance by username |
| Trend analysis | 7-day daily token count with rolling average |
| Feature engineering | Cyclical encoding of hour-of-day (`sin`/`cos`) to preserve continuity across midnight |
| Supervised learning | `sklearn.LinearRegression` for wait-time prediction — R² = 0.826, MAE = 2.16 min, tested on the newest fifth of the data |
| Moving-average baseline | Backtest predictor with no data leakage for comparison against regression |
| Model serialisation | `joblib` saves trained model to `models/` for reuse without retraining |
| Visualisation | 6 matplotlib charts rendered in QueueLess editorial style |
| Live in-browser analytics | Admin Analytics — peak hours, service distribution, staff metrics, drop-off rate, auto-refresh every 30s |
| Interactive report | Admin Report — traffic heatmap, hourly bar chart, AI staffing recommendations, print to PDF |

---

## 📦 Releases

For the change log, see [CHANGELOG.md](CHANGELOG.md); full per-release notes live in [docs/releases/](docs/releases).

| Version | Codename | Milestone | Highlights |
|---|---|---|---|
| [v2.0.0](docs/releases/v2.0.0.md) | **Atlas** | Reach | Several branches in one installation, each with its own queues, staff and reports; branch choice for customers, branch access per admin, all branches side by side |
| [v1.9.5](docs/releases/v1.9.5.md) | **Vega** | Reception | Hours per weekday, holidays, questions before a token, and a customer kiosk with printed tickets |
| [v1.9.0](docs/releases/v1.9.0.md) | **Cygnus** | Tuning | A Model training page for admins: database cluster health, progress towards the next retraining, the weekly runs and the model in use |
| [v1.8.5](docs/releases/v1.8.5.md) | **Lyra** | Grid | Express 5, Nodemailer 11, MongoDB 8 driver, Tailwind CSS 4 and Firebase 13, and a weekly workflow that retrains the forecast on real visits |
| [v1.8.0](docs/releases/v1.8.0.md) | **Kepler** | Orbit | Several desks on one line, a way back after a missed call, fair turns for priority customers, enforced opening hours and capacity |
| [v1.7.0](docs/releases/v1.7.0.md) | **Helios** | Voice | Spoken calls on the wall display, Urdu customer pages, running late without losing your number, daily summary email |
| [v1.6.5](docs/releases/v1.6.5.md) | **Sirius** | Clarity | Private ticket data, steady forecasts on the last 28 days, zero known vulnerabilities, one full-width frame for every page |
| [v1.6.0](docs/releases/v1.6.0.md) | **Cosmos** | LAN Connectivity & UI Polish | LAN support, interactive UI pass, session expiry, dark-mode fixes, professional repo structure |
| [v1.5.5](docs/releases/v1.5.5.md) | **Aurora** | Summit | Credits overhaul, documentation refresh, release re-coding |
| [v1.5.0](docs/releases/v1.5.0.md) | **Quasar** | Forge | LinkedIn-style docked message tray (persistent, live badge) |
| [v1.4.5](docs/releases/v1.4.5.md) | **Pulsar** | Insight | Clock-style time pickers, city selection at setup |
| [v1.4.0](docs/releases/v1.4.0.md) | **Orion** | Beacon | Industry-aware analytics, enriched CSV export, proper No-show/Skip button, deployment-gap fix |
| [v1.3.5](docs/releases/v1.3.5.md) | **Zenith** | Intelligent Collaboration | AI assistant (RAG) + workspace, internal messaging (1:1/group, reactions, receipts, attachments), event bus + notification center, secure sharing + QR, shared files (Spark-free), RBAC + audit log |
| [v1.3.0](docs/releases/v1.3.0.md) | **Polaris** | Relay | Token referral between counters, custom queue management, live "serving for" timer + next-in-queue, Industry Type rename, trained ML predictions, credits page |
| [v1.2.5](docs/releases/v1.2.5.md) | **Nebula** | Pulse | Proactive push alerts, per-service pause, re-queue, group tokens, SLA alerts, staff metrics, multi-admin, auto-reset, appointment merge |
| [v1.2.0](docs/releases/v1.2.0.md) | **Eclipse** | Crew | Profile management, priority queue engine, 8 new features, 0 vulnerabilities |
| [v1.0.5](docs/releases/v1.0.5.md) | **Comet** | Alive | Analytics report, AI suggestions, dynamic heatmap, UI fixes |
| [v1.0.0](docs/releases/v1.0.0.md) | **Nova** | Sight | **Pre-release** — core queue system, analytics dashboard, staff portal |

---

## 🧪 Testing

The backend ships **204 tests** (Jest + Supertest) covering the
queue engine, shared desks, referral, custom queues, RBAC, messaging, notifications,
sharing, uploads, the AI assistant, and every auth/error path. The Firebase
layer is mocked in-memory, so the suite runs with **no external services**:

```bash
cd backend && npm test
```

The frontend gate is the production build (`npm run build`); UI flows are
verified manually in **both light and dark mode**. The analytics pipeline
has a CI smoke test and 17 tests for the retraining rules
(`python -m unittest discover -s tests`).
See [docs/Development.md](docs/Development.md).

## 🛡️ Security

Browsers cannot write to Firebase RTDB; every write goes through the API using
the Admin SDK. They can read only the queue state, a public board without
names or ticket ids, the notice and content-free signals. Message/notification/file
content is served only after server-side membership + RBAC checks; passwords
and PINs are bcrypt-hashed; logins, token issuance, and the AI assistant are
rate-limited; sensitive admin actions land in an append-only audit log.
Report vulnerabilities privately — see [SECURITY.md](SECURITY.md).

## 🤝 Contributors

| | Name | Role |
|---|------|------|
| <img src="https://github.com/SufiyanAasim.png" width="48" height="48" alt="SufiyanAasim" /> | [Muhammad Sufiyan Aasim](https://github.com/SufiyanAasim) | Software Engineer · Data Sciences & AIMLOps |

See [CONTRIBUTING.md](CONTRIBUTING.md) to get involved.

## 📄 License

MIT License © 2026 Muhammad Sufiyan Aasim ([@SufiyanAasim](https://github.com/SufiyanAasim)) — see [LICENSE](LICENSE).

---

<div align="center">

⭐ **Star this repo if QueueLess saved you a queue.**

[Report Bug](https://github.com/SufiyanAasim/queueless/issues/new/choose) · [Request Feature](https://github.com/SufiyanAasim/queueless/issues/new/choose)

</div>
