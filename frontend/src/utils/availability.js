/** Same rules as the server's availability.service.js, so the page never offers what the server refuses. */
const DAY = 24 * 60;
export const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const minutesOf = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const shiftDate = (ymd, days) => new Date(Date.parse(`${ymd}T00:00:00Z`) + days * 864e5).toISOString().slice(0, 10);
const weekdayOf = (ymd) => DAYS[new Date(`${ymd}T00:00:00Z`).getUTCDay()];

/** Opening hours are Pakistan time, whatever the visitor's own clock says. */
export const hoursNow = (now = Date.now()) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);
export const dateNow = (now = Date.now()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

/** The hours that begin on a date: { open, close }, { closed: true }, or null when it never closes. */
export function hoursOn(hours, date, holidays) {
  if (holidays?.some(h => h.date === date)) return { closed: true };
  const day = hours?.days?.[weekdayOf(date)] || hours;
  if (day?.closed) return { closed: true };
  return day?.open && day?.close && day.open !== day.close ? { open: day.open, close: day.close } : null;
}

/** Minutes until closing, 0 when closed, or null when the counter has no hours. */
export function minutesToClose(hours, time = hoursNow(), date = dateNow(), holidays = null) {
  const at = minutesOf(time);
  const today = hoursOn(hours, date, holidays);
  if (today?.open) {
    const [open, close] = [today.open, today.close].map(minutesOf);
    if (at >= open && open > close) return close - at + DAY;
    if (at >= open && at < close) return close - at;
  }
  // Hours such as 20:00 to 02:00 belong to the day they begin on.
  const before = hoursOn(hours, shiftDate(date, -1), holidays);
  if (before?.open && before.open > before.close && at < minutesOf(before.close)) return minutesOf(before.close) - at;
  return today ? 0 : null;
}

/** The holidays a counter keeps. An emergency counter keeps none. */
export const holidaysFor = (service, cfg) => (service?.openOnHolidays ? null : cfg?.holidays || null);

/** True when a counter is outside its hours, now or at a given time. */
export const isClosed = (service, cfg, time, date) => minutesToClose(service?.workingHours, time, date, holidaysFor(service, cfg)) === 0;

/** Today's hours at a counter, as hoursOn() gives them. */
export const hoursToday = (service, cfg) => hoursOn(service?.workingHours, dateNow(), holidaysFor(service, cfg));

/** Today's holiday, or undefined. */
export const holidayToday = (cfg) => cfg?.holidays?.find(h => h.date === dateNow());

/** 'hours', 'full', 'closing', or null when a token can be taken. */
export function unavailable({ service, count, waitSeconds, lastTokens, holidays, priority = false }) {
  const left = minutesToClose(service.workingHours, undefined, undefined, holidays);
  if (left === 0) return 'hours';
  if (priority) return null;
  if (service.capacity > 0 && count >= service.capacity) return 'full';
  if (lastTokens && left !== null && waitSeconds >= left * 60) return 'closing';
  return null;
}

export const REASON_LABEL = { paused: 'Paused', hours: 'Closed', full: 'Full', closing: 'No more today' };
