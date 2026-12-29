/** Same rules as the server's availability.service.js, so the page never offers what the server refuses. */
const DAY = 24 * 60;
const minutesOf = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** Opening hours are Pakistan time, whatever the visitor's own clock says. */
export const hoursNow = (now = Date.now()) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);

/** Minutes until closing, 0 when closed, or null when the counter has no hours. */
export function minutesToClose(hours, at = hoursNow()) {
  if (!hours?.open || !hours?.close || hours.open === hours.close) return null;
  const [open, close, now] = [hours.open, hours.close, at].map(minutesOf);
  const isOpen = open < close ? now >= open && now < close : now >= open || now < close;
  return isOpen ? (close - now + DAY) % DAY : 0;
}

/** 'hours', 'full', 'closing', or null when a token can be taken. */
export function unavailable({ service, count, waitSeconds, lastTokens, priority = false }) {
  const left = minutesToClose(service.workingHours);
  if (left === 0) return 'hours';
  if (priority) return null;
  if (service.capacity > 0 && count >= service.capacity) return 'full';
  if (lastTokens && left !== null && waitSeconds >= left * 60) return 'closing';
  return null;
}

export const REASON_LABEL = { paused: 'Paused', hours: 'Closed', full: 'Full', closing: 'No more today' };
