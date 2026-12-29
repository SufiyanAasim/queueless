import { useEffect, useState } from 'react';
import { apiError } from '../utils/tokens.js';

/** The desk someone works at. Saves when they press Enter or leave the box. */
export default function DeskField({ value, label, save, onError, className = '' }) {
  const [text, setText] = useState(value || '');
  const [busy, setBusy] = useState(false);
  useEffect(() => { setText(value || ''); }, [value]);

  const commit = async () => {
    if (busy || text.trim() === (value || '')) return;
    setBusy(true);
    onError(null);
    try { await save(text.trim() || null); }
    catch (e) { setText(value || ''); onError(apiError(e, 'The desk could not be saved.')); }
    finally { setBusy(false); }
  };

  return (
    <input
      value={text} onChange={e => setText(e.target.value)} onBlur={commit} disabled={busy}
      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }}
      aria-label={label} maxLength={12} placeholder="None" className={`field ${className}`}
    />
  );
}
