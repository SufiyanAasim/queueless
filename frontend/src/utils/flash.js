import { useEffect, useState } from 'react';

/**
 * A one-time message for the next sign-in screen. It lives in sessionStorage
 * because the redirects that lead there can replace router state or reload.
 */
const KEY = 'queueless.flash';

export function setFlash(kind) {
  try { sessionStorage.setItem(KEY, kind); } catch { /* storage blocked */ }
}

export function useFlash() {
  const [kind] = useState(() => { try { return sessionStorage.getItem(KEY); } catch { return null; } });
  useEffect(() => { try { sessionStorage.removeItem(KEY); } catch { /* storage blocked */ } }, []);
  return kind;
}
