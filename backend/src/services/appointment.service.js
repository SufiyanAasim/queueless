const crypto = require('crypto');
const Joi = require('joi');
const { refs } = require('../config/firebase');
const { localDate, localTime } = require('../utils/localTime');

const bookingSchema = Joi.object({
  name: Joi.string().trim().min(1).max(100).required(),
  service: Joi.string().trim().min(1).max(50).required(),
  date: Joi.string().pattern(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/).required()
    .messages({ 'string.pattern.base': 'date must be in YYYY-MM-DD format.' }),
  timeSlot: Joi.string().pattern(/^([01]\d|2[0-3]):[0-5]\d$/).required()
    .messages({ 'string.pattern.base': 'timeSlot must be in HH:MM format.' }),
  phone: Joi.string().trim().max(30).allow('', null),
  email: Joi.string().trim().email({ tlds: { allow: false } }).max(200).allow('', null),
});

function badRequest(message) {
  return Object.assign(new Error(message), { statusCode: 400 });
}

async function book(input) {
  const { value, error } = bookingSchema.validate(input || {}, { stripUnknown: true });
  if (error) throw badRequest(error.details[0].message);

  // Rejects dates like 2026-02-31 that match the pattern but do not exist.
  const parsed = new Date(`${value.date}T00:00:00Z`);
  if (isNaN(parsed) || parsed.toISOString().slice(0, 10) !== value.date) {
    throw badRequest('date is not a real calendar date.');
  }

  const today = localDate();
  if (value.date < today || (value.date === today && value.timeSlot <= localTime())) {
    throw badRequest('That time has already passed. Please pick a later slot.');
  }

  const id = crypto.randomUUID();
  const record = {
    id,
    name: value.name,
    service: value.service,
    date: value.date,
    timeSlot: value.timeSlot,
    phone: value.phone || null,
    email: value.email || null,
    bookedAt: Date.now(),
    status: 'pending',
    note: null,
  };
  await refs.appointment(id).set(record);
  return record;
}

module.exports = { book };
