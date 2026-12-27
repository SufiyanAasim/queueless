import { getServices, getServiceLabel } from './industry.js';

/** Priority and referred tokens are served before regular ones. */
export const isPriorityTier = (t) => t.priority === 'priority' || t.referred === true;

/** The number, unless its holder let others go first. */
const placeOf = (t) => t.place ?? t.number;

/** Same serving order as the server: priority tier first, then by number. */
export function compareTokens(a, b) {
  const ap = isPriorityTier(a), bp = isPriorityTier(b);
  if (ap !== bp) return ap ? -1 : 1;
  return placeOf(a) - placeOf(b);
}

export function waitingFor(tokens, service) {
  return tokens.filter(t => t.status === 'waiting' && t.service === service).sort(compareTokens);
}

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

/** People waiting and the expected wait for each service, from live tokens. */
export function serviceWaits(services, tokens, cfg) {
  return services.map(s => {
    const count = tokens.filter(t => t.status === 'waiting' && t.service === s.id).length;
    return { ...s, count, waitSeconds: count * (s.avgServiceSeconds || cfg.serviceSeconds?.[s.id] || cfg.avgServiceSeconds || 180) };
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

/** The token called most recently, across every counter. */
export const latestCalled = (tokens) =>
  tokens.filter(t => t.status === 'called').sort((a, b) => (b.calledAt || 0) - (a.calledAt || 0))[0] || null;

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
