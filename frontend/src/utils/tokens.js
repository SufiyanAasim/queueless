import { getServices, getServiceLabel } from './industry.js';
import { holidaysFor, unavailable } from './availability.js';

/** Priority and referred tokens are served before regular ones. */
export const isPriorityTier = (t) => t.priority === 'priority' || t.referred === true;

/** The number, unless its holder was moved. */
const placeOf = (t) => t.place ?? t.number;

/** Same serving order as the server: priority tier first, then by number. */
export function compareTokens(a, b) {
  const ap = isPriorityTier(a), bp = isPriorityTier(b);
  if (ap !== bp) return ap ? -1 : 1;
  return placeOf(a) - placeOf(b);
}

/**
 * One counter's line in calling order, by the same rules as the server's
 * line.service.js. With `ratio`, a regular token is called after that many
 * priority tokens in a row. `run` is how many have been called so far.
 */
export function orderLine(waiting, ratio, run = 0) {
  const sorted = [...waiting].sort(compareTokens);
  if (!ratio) return sorted;
  const priority = sorted.filter(isPriorityTier);
  const regular = sorted.filter(t => !isPriorityTier(t));
  const out = [];
  let inARow = run;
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

export function waitingFor(tokens, service, cfg, state) {
  return orderLine(tokens.filter(t => t.status === 'waiting' && t.service === service), cfg?.priorityRatio, state?.turns?.[service]);
}

/** Everyone being served at a counter, one per desk. */
export const calledFor = (tokens, service) =>
  tokens.filter(t => t.status === 'called' && t.service === service).sort((a, b) => a.calledAt - b.calledAt);

/** Desks share one line, so the wait is split between them. */
export const desksFor = (tokens, service) => Math.max(1, calledFor(tokens, service).length);

/** "4" reads "Desk 4". Anything else, such as "Room 4", stays as typed, on one line. */
export const deskName = (desk, t = plain) => (/^\d+$/.test(desk) ? t('Desk\u00a0{n}', { n: desk }) : desk.replace(/ /g, '\u00a0'));

/** When a number was last announced. */
export const announcedAt = (t) => t.recalledAt || t.calledAt || 0;

/** Letters shown before the number: the queue's own prefix, or its initial. */
export function servicePrefix(service, industry) {
  const configured = getServices(industry).find(s => s.id === service)?.prefix;
  return configured || getServiceLabel(service, industry).slice(0, 1).toUpperCase();
}

/**
 * The code a customer sees, such as G-041. A referred token keeps the letters
 * it was issued with, so it still matches the ticket in the customer's hand.
 */
export function tokenCode(token, industry) {
  if (!token) return '';
  const issuedBy = token.issuedService || token.referralHistory?.[0]?.fromService || token.service;
  return `${servicePrefix(issuedBy, industry)}-${String(token.number).padStart(3, '0')}`;
}

/** People waiting, the expected wait, and why a service gives no tokens right now. */
export function serviceWaits(services, tokens, cfg, priority = false) {
  return services.map(s => {
    const count = tokens.filter(t => t.status === 'waiting' && t.service === s.id).length;
    const each = s.avgServiceSeconds || cfg.serviceSeconds?.[s.id] || cfg.avgServiceSeconds || 180;
    const waitSeconds = (count * each) / desksFor(tokens, s.id);
    return { ...s, count, waitSeconds, reason: unavailable({ service: s, count, waitSeconds, lastTokens: cfg.lastTokens, holidays: holidaysFor(s, cfg), priority }) };
  });
}

/**
 * Counters to show staff: the active ones, plus any that were turned off or
 * replaced while people were still in line there, so nobody is stranded.
 */
export function withStranded(services, tokens, industry) {
  const known = new Set(services.map(s => s.id));
  const extra = [...new Set(tokens.filter(t => ['called', 'waiting'].includes(t.status) && !known.has(t.service)).map(t => t.service))];
  return [...services, ...extra.map(id => ({ id, title: getServiceLabel(id, industry), desc: 'Closed to new customers', closed: true }))];
}

/** The token announced most recently, across every counter. */
export const latestCalled = (tokens) =>
  tokens.filter(t => t.status === 'called').sort((a, b) => announcedAt(b) - announcedAt(a))[0] || null;

const plain = (text, vars) => text.replace(/\{(\w+)\}/g, (_, k) => vars[k]);

/** "12 min", "1 h 5 min". Anything under a minute reads "under 1 min". */
export function formatMinutes(seconds, t = plain) {
  const m = Math.round((seconds || 0) / 60);
  if (m < 1) return t('under 1 min', {});
  if (m < 60) return t('{m} min', { m });
  return m % 60 ? t('{h} h {m} min', { h: Math.floor(m / 60), m: m % 60 }) : t('{h} h', { h: m / 60 });
}

export const waitedFor = (token, now = Date.now()) => formatMinutes((now - token.issuedAt) / 1000);

export const clockTime = (ts) =>
  new Date(ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

/** Local calendar date as YYYY-MM-DD (toISOString would give the UTC date). */
export function localDate(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Reads YYYY-MM-DD as a local day, so weekday names do not shift west of UTC. */
export function parseLocalDate(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export const apiError = (e, fallback) => e?.response?.data?.error || fallback;

/** 9 becomes "9 am", 0 becomes "12 am". */
export const hourName = (h) => `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}`;

/** "45 sec", "4 min 10 sec". */
export function formatDuration(seconds) {
  const total = Math.round(seconds || 0);
  const m = Math.floor(total / 60);
  const s = total % 60;
  if (!m) return `${s} sec`;
  return s ? `${m} min ${s} sec` : `${m} min`;
}
