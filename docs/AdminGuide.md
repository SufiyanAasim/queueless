# Admin guide

Sign in at `/admin/login`. Sessions expire automatically (default 8 h) —
you'll be returned to the login screen with a notice.

## First-time setup (`/admin/setup`)

Organisation name, **city** (dropdown + custom), Industry Type (sets the
default queues), display-board welcome message, SLA wait target, and the
daily auto-reset time (clock picker). Saving updates the status bar
immediately.

**Rules for the line**: priority customers always go first, or take turns, with
one regular customer after every one to five priority ones. You can also stop
giving out tokens once the people waiting fill the time until closing.

**Daily summary by email**: up to five addresses and a time. The email has
the day's totals and no customer names. Each branch sends its own. It needs the SMTP settings on the
server.

## Branches (`/admin/branches`)

Each branch has its own queues, settings, holidays, display board, bookings,
feedback, staff and reports. The list at the top of the menu says which one you
are looking at, and switches to another.

- **Add a branch**: give it a name and choose whose counters to copy. Then switch
  to it, check its settings, and add its staff.
- **Compare**: the page shows today's figures of every branch and refreshes every
  30 seconds.
- **Close a branch**: possible once nobody is in line. Customers can no longer
  choose it and its staff cannot work there. Nothing is deleted, and **Open
  again** brings it back. The first branch cannot be closed.
- **Staff** work in one branch. Move them on the **Staff** page, then check their
  counter and desk in the new branch.
- **Admins** can use every branch, or only the ones you tick on the **Admins**
  page. Only an administrator of every branch can manage admins and branches.

Messages, shared files, the audit log and the forecast model are shared by all
branches. Open the display board and the kiosk from the branch they stand in: the
address then keeps that branch.

## Display board (`/display`)

Open it on the wall screen and pick a voice at the top: English, Urdu or both.
Click the screen once so the browser allows sound. The controls fade when
nobody is at the screen, and the choice is kept on that device.

## Dashboard (`/admin`)

- Per-counter columns: now serving (with live "serving for" timer),
  **Next in Queue** indicator, waiting list with priority/referred badges.
- **Call Next** per counter, **Call Next Priority** across counters,
  **⊘ No-show / Skip**, and **Refer to another counter →** (transfers the
  live token — it keeps its number and gets priority at the destination).
- A counter with several desks shows **See desks**. Each desk has its own
  buttons: finish and call the next person, finish, call again, refer, no show.
- Find a missed token with the search box and **Bring back** makes it next.
- Global pause/resume/reset, per-service pause, live announcements,
  token lookup with inline notes, SLA overdue alerts (click through to
  Analytics), ML **Auto Mode**.
- Metric tiles deep-link into Analytics.

## Queues (`/admin/queues`)

Create/edit/disable/archive/delete custom queues (delete is blocked while
tokens are active). Per queue: token prefix, capacity, average service
time, working hours (clock pickers), staff assignment, live analytics,
and a shareable snapshot (link + QR).

Capacity and working hours are enforced: customers cannot take a token at a
full or closed counter. Priority customers are let in when it is full, and
confirmed bookings always are. Hours use Pakistan time.

**Hours that differ by day.** Choose **Set different hours for some days** and
give a weekday its own times, or close it. A night shift such as 20:00 to 02:00
belongs to the day it begins on.

**Questions for the customer.** A queue can ask up to five: a short answer, one
choice from a list, or yes or no. Staff see the answers next to the number. They
are not copied to the analytics database, and they go when the queue is cleared.
Answers given with a booking stay with that booking.

## Holidays (`/admin/setup`)

Add the days you are closed. Nobody can take a token or book a visit then, and
the customer pages say why. The built-in Emergency counter stays open, and so
does any queue with **Open on holidays too**. Past days are removed the next
time you save the settings.

## Customer kiosk (`/self-service`)

A screen at the entrance where visitors touch a service and get a ticket. Under
**Settings > Customer kiosk**, choose the paper and open the link on the device.

- It starts over after 45 seconds without a touch, and 15 seconds after a
  ticket. No ticket is kept on the device.
- To print without a dialog, make the receipt printer the default and start
  Chrome like this, with your own address:
  `chrome --kiosk --kiosk-printing "https://your-site/self-service?paper=80"`
- One network address can take 10 tokens a minute. Phones on the same Wi-Fi
  count too.

## Bookings (`/admin/appointments`)

Customers book at `/book`. Confirm or cancel each request here. When its time
comes, a confirmed booking joins the priority line by itself.

On free hosting the server sleeps when nobody uses it. When it wakes, it adds the
bookings it slept through, up to 30 minutes after their time and on the same day.
Each booking gets one token. Later than that, it is listed under **Missed**: if
the customer is there, give them a token at the desk.

## Feedback (`/admin/feedback`)

Ratings and comments from customers, with the average. To add what someone said at
the desk, paste the link or ID of their ticket. The visit must be finished.

## Analytics (`/admin/analytics`)

Live data (auto-refresh 30 s) filtered to your current Industry Type /
custom queues — counters with no activity don't clutter the charts.
Includes Smart Staffing recommendations, staff performance, predictive
insights (trained ML with heuristic fallback), and the enriched CSV export
(token numbers, serving counter, organisation name).

## Model training (`/admin/training`)

The forecast can learn from your own visits every week. This page shows how far
that is:

- **Database cluster**: whether MongoDB answers, how fast, and how much it holds.
- **Visits to learn from**: three bars show what is still missing. Training
  needs 100 finished visits over 5 days, and 30 that the live model has not
  seen. Visits closed by auto mode do not count.
- **Last training run**: how it ended, step by step, with the earlier runs and
  the time of the next one.
- **Model in use**: sample data, or your own visits.

When a better model is found, a notice links to its pull request on GitHub.
Merging it puts the model to work. The page only reads: runs are started on
GitHub. See [Weekly retraining](Deployment.md#weekly-retraining) for the setup.

## Team & accounts

- **Staff** (`/admin/staff`): create staff with service, desk + optional kiosk
  PIN; presence dots show who's online.
- **Admins** (`/admin/manage`): create Admin or Manager accounts;
  superadmins can change roles inline. Managers run operations but cannot
  manage accounts.
- **Activity** (`/admin/audit`): append-only audit trail of sensitive
  actions.

## Workspace tools

- **✦ AI Assistant** — floating button (bottom-left) or full workspace
  under the ADMIN ▾ menu. Answers only from live queue data.
- **💬 Messaging** — docked tray (bottom-right): 1:1 and group chats,
  reactions, read receipts, small attachments. Panels close automatically
  when you switch screens.
- **🔔 Notifications** — header bell + full screen (`/notifications`).
- **📁 Shared files** (`/files`) — drag-and-drop ≤ 2 MB.
