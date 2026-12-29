import { useEffect } from 'react';
import { apiStaffPresence } from '../services/api.js';

const REPORT_MS = 45_000;

/** Tells the server this person is at their counter, for as long as the page is open. */
export function usePresence(username) {
  useEffect(() => {
    if (!username) return undefined;
    const report = (online) => apiStaffPresence(online).catch(() => { /* the next report tries again */ });
    report(true);
    const id = setInterval(() => report(true), REPORT_MS);
    return () => { clearInterval(id); report(false); };
  }, [username]);
}
