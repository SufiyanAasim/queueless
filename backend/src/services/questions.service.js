/**
 * Questions a counter asks before it gives out a token, such as "Which
 * documents do you have?". The answers are kept on the token with the text of
 * the question, so they still make sense after an admin changes the list.
 */
const crypto = require('crypto');

const TYPES = ['text', 'choice', 'yesno'];
const MAX_QUESTIONS = 5;
const MAX_OPTIONS = 8;
const MAX_ANSWER = 200;

const fail = (message, code) => Object.assign(new Error(message), { statusCode: 400, ...(code && { code }) });
const text = (value, max) => (typeof value === 'string' || typeof value === 'number' ? String(value).trim().slice(0, max) : '');

/** Checked questions as an admin wrote them, or null when there are none. */
function parseQuestions(value) {
  if (value === null || value === undefined) return null;
  if (!Array.isArray(value)) throw fail('questions must be a list.');
  if (value.length > MAX_QUESTIONS) throw fail(`A queue can ask ${MAX_QUESTIONS} questions at most.`);
  const ids = new Set();
  const questions = value.map(q => {
    const label = text(q?.label, 120);
    if (!label) throw fail('Every question needs some text.');
    if (!TYPES.includes(q.type)) throw fail(`The kind of a question must be one of: ${TYPES.join(', ')}.`);
    const id = typeof q.id === 'string' && /^[a-z0-9]{4,12}$/.test(q.id) && !ids.has(q.id) ? q.id : crypto.randomBytes(4).toString('hex');
    ids.add(id);
    const out = { id, label, type: q.type, required: q.required === true };
    if (q.type === 'choice') {
      out.options = [...new Set((Array.isArray(q.options) ? q.options : []).map(o => text(o, 60)).filter(Boolean))];
      if (out.options.length < 2 || out.options.length > MAX_OPTIONS) throw fail(`"${label}" needs 2 to ${MAX_OPTIONS} different choices.`);
    }
    return out;
  });
  return questions.length ? questions : null;
}

/** What a customer answered, as [{ question, answer }], or null. */
function readAnswers(questions, given) {
  const answers = [];
  for (const q of questions || []) {
    const answer = text(given?.[q.id], MAX_ANSWER);
    if (!answer) {
      if (q.required) throw fail(`Please answer: ${q.label}`, 'ANSWERS');
      continue;
    }
    const allowed = q.type === 'yesno' ? ['Yes', 'No'] : q.type === 'choice' ? q.options : null;
    if (allowed && !allowed.includes(answer)) throw fail(`Please choose one of the answers for: ${q.label}`, 'ANSWERS');
    answers.push({ question: q.label, answer });
  }
  return answers.length ? answers : null;
}

module.exports = { parseQuestions, readAnswers };
