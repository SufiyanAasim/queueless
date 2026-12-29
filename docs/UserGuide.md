# Customer guide

No app install — everything runs in the browser.

## Take a token (`/take`)

If there are several branches, choose the one you are visiting. Your device
remembers it, and you can change it at the top of the page.

1. Pick a service — each card shows the live waiting count and estimated
   wait (computed from real observed service times, not a fixed number).
   A counter can also show **Closed**, **Full** or **No more today**.
   Some counters ask a few short questions first.
2. Optionally: your name, priority request (elderly / medical / VIP),
   group size (1–5), and an email for a tracking link.
3. Tap **Issue my token** — you get a token number instantly.

## Track your token (`/token/:id`)

- Live position, people ahead, and ETA — updates in real time.
- Browser notifications at **position 2** ("almost up") and
  **position 1** ("you're next"), even in background tabs.
- Confetti + sound when your number is called.
- **Running late?** Tap **Move me back** to let the next three people go
  first. You keep your number, and you can do this twice.
- **Missed your call?** Tap **I am here now** within 30 minutes. You keep your
  number and up to three people go first. This works once.
- When a counter has several desks, your ticket says which one to go to.
- If your token expires, **re-queue** it within 2 hours.
- If staff refer you to another counter, your token follows you
  automatically — same number, priority at the new counter.

## Urdu

Tap **اردو** in the header to read every customer page in Urdu, and
**English** to switch back. The choice stays on your device.

## Other screens

| Screen | Purpose |
|--------|---------|
| `/` | Home, usual busy hours, and a QR code to join the queue |
| `/book` | Pre-book an appointment (auto-converts to a priority token at slot time) |
| `/self-service` | Kiosk at the entrance: touch a service, take the printed ticket |
| `/lookup` | Recover a token by ID |
| `/history` | Every token taken on this device |
| `/display` | TV display board (now serving, per counter) |
| `/feedback/:tokenId` | Rate your visit after being served |
| `/credits` | About the developer |
