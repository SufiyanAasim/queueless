/**
 * Whether a counter gives out tokens right now: its opening hours, its limit,
 * and whether the line already fills the time left before closing.
 * The frontend shows the same answer from utils/availability.js.
 */
const { localTime } = require('../utils/localTime');

const DAY = 24 * 60;
const minutesOf = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** Minutes until closing, 0 when closed, or null when the counter has no hours. */
function minutesToClose(hours, now = localTime()) {
  if (!hours?.open || !hours?.close || hours.open === hours.close) return null;
  const [open, close, at] = [hours.open, hours.close, now].map(minutesOf);
  // Hours such as 20:00 to 02:00 run past midnight.
  const isOpen = open < close ? at >= open && at < close : at >= open || at < close;
  return isOpen ? (close - at + DAY) % DAY : 0;
}

/** 'hours', 'full', 'closing', or null when a token can be taken. */
function unavailable({ queue, waiting, desks = 1, perPerson, priority = false, lastTokens = false, now }) {
  if (!queue) return null;
  const left = minutesToClose(queue.workingHours, now);
  if (left === 0) return 'hours';
  // Someone who needs priority service is never turned away over a long line.
  if (priority) return null;
  if (queue.capacity > 0 && waiting >= queue.capacity) return 'full';
  if (lastTokens && left !== null && (waiting * perPerson) / Math.max(1, desks) >= left * 60) return 'closing';
  return null;
}

const REASONS = {
  hours: 'This counter is closed at this time. Please check its opening hours.',
  full: 'This counter is full right now. Please try again a little later.',
  closing: 'No more tokens for today. The people already waiting fill the time until closing.',
};

module.exports = { minutesToClose, unavailable, REASONS };
