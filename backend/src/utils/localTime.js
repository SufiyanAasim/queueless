/**
 * Wall-clock helpers in the organisation's time zone.
 *
 * Appointment slots and the daily reset are entered as local times, so they
 * must be compared with local time and not with the server's UTC clock.
 */
const TIME_ZONE = 'Asia/Karachi';

/** Today's date as YYYY-MM-DD. */
function localDate(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** Current time as HH:MM (00 to 23 hours). */
function localTime(now = new Date()) {
  return new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);
}

/** Current hour, 0 to 23. */
const localHour = (now = new Date()) => Number(localTime(now).slice(0, 2));

module.exports = { TIME_ZONE, localDate, localTime, localHour };
