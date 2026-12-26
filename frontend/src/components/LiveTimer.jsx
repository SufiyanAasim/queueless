import { useState, useEffect } from 'react';

/** Current time, refreshed on an interval so relative times stay correct. */
export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

/** Elapsed time as m:ss (or h:mm:ss), ticking every second. */
export default function LiveTimer({ since, className = '' }) {
  const now = useNow();
  if (!since) return null;
  const total = Math.max(0, Math.floor((now - since) / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return <span className={className}>{h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`}</span>;
}
