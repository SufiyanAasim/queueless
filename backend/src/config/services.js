/** Counters that exist without an admin defining them. Mirrors frontend/src/utils/industry.js. */
const BUILT_IN_SERVICES = Object.freeze({
  general: ['general', 'consultation', 'transaction', 'billing', 'support'],
  bank: ['new_account', 'loan', 'forex', 'card_services', 'priority_banking', 'locker', 'general'],
  medical: ['opd', 'eye_specialist', 'cardiology', 'dental', 'ent', 'dermatology', 'orthopedics', 'pediatrics', 'gynecology', 'lab', 'pharmacy', 'radiology', 'emergency'],
  restaurant: ['table_small', 'table_medium', 'table_large', 'reservation', 'takeaway', 'bar'],
});

const ALL_BUILT_IN = new Set(Object.values(BUILT_IN_SERVICES).flat());

module.exports = { BUILT_IN_SERVICES, isBuiltIn: (key) => ALL_BUILT_IN.has(key) };
