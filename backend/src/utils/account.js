/**
 * Shared validation for account credentials.
 *
 * Usernames are used directly as Realtime Database keys, which cannot contain
 * . # $ [ ] / or control characters. Checking here turns what used to be an
 * unhandled 500 from the database SDK into a clear 400 for the caller.
 */
// eslint-disable-next-line no-control-regex
const UNSAFE_KEY_RE = /[.#$/[\]\u0000-\u001f\u007f]/;

function badRequest(message) {
  return Object.assign(new Error(message), { statusCode: 400 });
}

/** True when `value` can safely be used as a database key. */
function isSafeKey(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 100 && !UNSAFE_KEY_RE.test(value);
}

function parseUsername(value) {
  const username = typeof value === 'string' ? value.trim() : '';
  if (username.length < 3 || username.length > 50) {
    throw badRequest('Username must be 3 to 50 characters.');
  }
  if (!isSafeKey(username)) {
    throw badRequest('Username cannot contain . # $ [ ] or /');
  }
  return username;
}

function parsePassword(value, label = 'Password') {
  if (typeof value !== 'string' || value.length < 8) {
    throw badRequest(`${label} must be at least 8 characters.`);
  }
  if (value.length > 200) throw badRequest(`${label} must be 200 characters or less.`);
  return value;
}

/**
 * Reject ids that are not a single database key. Express decodes %2F, so an
 * unchecked id could otherwise reach a different part of the database.
 */
function guardParams(router, ...names) {
  names.forEach(name => router.param(name, (req, res, next, value) => {
    next(isSafeKey(value) ? undefined : badRequest('That id is not valid.'));
  }));
}

module.exports = { guardParams, isSafeKey, parseUsername, parsePassword, badRequest };
