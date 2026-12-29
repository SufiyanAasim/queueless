/**
 * Whether a counter gives out tokens right now: its opening hours, holidays,
 * its limit, and whether the line already fills the time left before closing.
 * The frontend shows the same answer from utils/availability.js.
 */
const { localDate, localTime } = require('../utils/localTime');

const DAY = 24 * 60;
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const minutesOf = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const shiftDate = (ymd, days) => new Date(Date.parse(`${ymd}T00:00:00Z`) + days * 864e5).toISOString().slice(0, 10);
const weekdayOf = (ymd) => DAYS[new Date(`${ymd}T00:00:00Z`).getUTCDay()];

/** The hours that begin on a date: { open, close }, { closed: true }, or null when it never closes. */
function hoursOn(hours, date, holidays) {
  if (holidays?.some(h => h.date === date)) return { closed: true };
  const day = hours?.days?.[weekdayOf(date)] || hours;
  if (day?.closed) return { closed: true };
  return day?.open && day?.close && day.open !== day.close ? { open: day.open, close: day.close } : null;
}

/** Minutes until closing, 0 when closed, or null when the counter has no hours. */
function minutesToClose(hours, time = localTime(), date = localDate(), holidays = null) {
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

/** 'hours', 'full', 'closing', or null when a token can be taken. */
function unavailable({ queue, waiting, desks = 1, perPerson, priority = false, lastTokens = false, holidays = null, now, date }) {
  const left = minutesToClose(queue?.workingHours, now, date, queue?.openOnHolidays ? null : holidays);
  if (left === 0) return 'hours';
  // Someone who needs priority service is never turned away over a long line.
  if (priority || !queue) return null;
  if (queue.capacity > 0 && waiting >= queue.capacity) return 'full';
  if (lastTokens && left !== null && (waiting * perPerson) / Math.max(1, desks) >= left * 60) return 'closing';
  return null;
}

const REASONS = {
  hours: 'This counter is closed at this time. Please check its opening hours.',
  full: 'This counter is full right now. Please try again a little later.',
  closing: 'No more tokens for today. The people already waiting fill the time until closing.',
};

module.exports = { DAYS, hoursOn, minutesToClose, unavailable, REASONS };
