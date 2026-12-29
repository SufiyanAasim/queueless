/**
 * Turns confirmed bookings into priority tokens when their time comes. A server
 * that was asleep then catches up when it wakes, until LIMIT_MINUTES have passed.
 */
const crypto = require('crypto');
const { refs } = require('../config/firebase');
const { withBranch } = require('../config/branch');
const { forEachBranch } = require('./branch.service');
const queueService = require('./queue.service');
const analytics = require('./analytics.service');
const { localDate, localTime } = require('../utils/localTime');

const INTERVAL_MS = 60 * 1000;
const LIMIT_MINUTES = 30;
// A run that has not finished a booking after this long was cut off.
const CLAIM_MS = 2 * 60 * 1000;
let timer = null;

function timeSlotToMinutes(hhmm) {
  const [hh, mm] = hhmm.split(':').map(Number);
  return hh * 60 + mm;
}

/** Confirmed, and not in the line yet. */
const isExpected = (appt) => appt.status === 'confirmed' && !appt.mergedAt;
const minutesLate = (appt) => timeSlotToMinutes(localTime()) - timeSlotToMinutes(appt.timeSlot || '');

/** Its time has come, and it can still join the line today. */
function isDue(appt) {
  if (!isExpected(appt) || appt.date !== localDate()) return false;
  const late = minutesLate(appt);
  return late >= 0 && late < LIMIT_MINUTES;
}

/** It never joined the line, and it is too late for that now. */
function isMissed(appt) {
  if (!isExpected(appt)) return false;
  const today = localDate();
  return appt.date < today || (appt.date === today && minutesLate(appt) >= LIMIT_MINUTES);
}

/**
 * Reserves a booking for this run and settles the id of its token. Two servers
 * can run side by side during a deploy, and only one gets the booking. Whoever
 * tries again after a failure uses the same id, so there is never a second token.
 */
async function claim(id) {
  const result = await refs.appointment(id).transaction((appt) => {
    // The database may ask with null first, before it has read the booking.
    if (!appt) return appt;
    if (!isDue(appt) || Date.now() - (appt.claimedAt || 0) < CLAIM_MS) return undefined;
    return { ...appt, tokenId: appt.tokenId || withBranch(crypto.randomUUID()), claimedAt: Date.now() };
  });
  return result.committed ? result.snapshot.val() : null;
}

async function joinLine(id) {
  const appt = await claim(id);
  if (!appt) return;
  try {
    const given = (await refs.token(appt.tokenId).once('value')).val();
    const token = given || await queueService.issueToken({
      id: appt.tokenId,
      service: appt.service || 'general',
      priority: 'priority',
      patientName: appt.name || null,
      booked: true,
      answered: appt.answers || null,
    });
    await refs.appointment(id).update({ mergedAt: Date.now(), claimedAt: null });
    analytics.logEvent({
      event_type: 'appointment_merged',
      token_id: token.id,
      token_number: token.number,
      service: token.service,
      timestamp: Date.now(),
      appointment_id: id,
    }).catch(err => console.error('[analytics]', err.message));
    console.log(`[appointmentMerge] Merged appointment ${id} → token ${token.id} (#${token.number})`);
  } catch (err) {
    // The next run may try again at once. The token id stays.
    await refs.appointment(id).update({ claimedAt: null });
    throw err;
  }
}

async function mergeTick() {
  try {
    const snap = await refs.appointments().once('value');
    for (const { id } of Object.values(snap.val() || {}).filter(isDue)) {
      try {
        await joinLine(id);
      } catch (err) {
        console.error(`[appointmentMerge] Failed to merge appointment ${id}:`, err.message);
      }
    }
  } catch (err) {
    console.error('[appointmentMerge] tick error (non-fatal):', err.message);
  }
}

function startAppointmentMerge() {
  if (timer) return;
  const mergeAll = () => forEachBranch(mergeTick).catch(err => console.error('[appointmentMerge]', err.message));
  timer = setInterval(mergeAll, INTERVAL_MS);
  mergeAll();
  console.log('[appointmentMerge] Appointment merge service started (checks every minute).');
}

function stopAppointmentMerge() {
  if (timer) { clearInterval(timer); timer = null; }
}

module.exports = { startAppointmentMerge, stopAppointmentMerge, mergeTick, isMissed };
