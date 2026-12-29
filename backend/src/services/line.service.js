/**
 * The order people are called in. Kept free of database code, because the
 * frontend repeats the same rules in utils/tokens.js and both must agree.
 */

/**
 * Priority tokens, and tokens referred from another counter: those people have
 * already waited once, so they go ahead of fresh walk-ins.
 */
const isPriorityTier = (t) => t.priority === 'priority' || t.referred === true;

/** Order within a tier: the number, unless its holder was moved. */
const placeOf = (t) => t.place ?? t.number;

function compareTokens(a, b) {
  const ap = isPriorityTier(a);
  const bp = isPriorityTier(b);
  if (ap !== bp) return ap ? -1 : 1;
  return placeOf(a) - placeOf(b);
}

/**
 * One counter's waiting tokens in calling order.
 *
 * Without a ratio every priority token goes first. With one, a regular token is
 * called after that many priority tokens in a row. `run` is how many have been
 * called in a row so far while someone regular waited.
 */
function orderLine(waiting, ratio = null, run = 0) {
  const sorted = [...waiting].sort(compareTokens);
  if (!ratio) return sorted;
  const priority = sorted.filter(isPriorityTier);
  const regular = sorted.filter(t => !isPriorityTier(t));
  const out = [];
  let inARow = run || 0;
  while (priority.length || regular.length) {
    if (regular.length && (!priority.length || inARow >= ratio)) {
      out.push(regular.shift());
      inARow = 0;
    } else {
      out.push(priority.shift());
      inARow = regular.length ? inARow + 1 : 0;
    }
  }
  return out;
}

/**
 * The `place` that puts someone behind the first `after` people of their tier.
 * Null when nobody is there: the token's own number is then right.
 */
function placeBehind(tierLine, after) {
  if (!tierLine.length) return null;
  if (after <= 0) return placeOf(tierLine[0]) - 1;
  const last = placeOf(tierLine[Math.min(after, tierLine.length) - 1]);
  const next = tierLine[after];
  // Behind everyone, stay below the next whole number: a newcomer will get it.
  return (last + (next ? placeOf(next) : Math.floor(last) + 1)) / 2;
}

module.exports = { isPriorityTier, placeOf, compareTokens, orderLine, placeBehind };
