import { useEffect, useState } from 'react';
import { apiClearAnnouncement, apiSetAnnouncement } from '../services/api.js';
import { apiError } from '../utils/tokens.js';
import { Notice } from './ui.jsx';

/** One message shown on the display board and on every customer page. */
export default function AnnouncementPanel({ current }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const live = current?.message || '';
  useEffect(() => { setText(live); }, [live]);

  const run = async (fn) => {
    setBusy(true);
    setError(null);
    try { await fn(); }
    catch (e) { setError(apiError(e, 'The notice could not be changed.')); }
    finally { setBusy(false); }
  };

  return (
    <section className="panel panel-pad">
      <h2 className="font-semibold">Notice for customers</h2>
      <p className="mt-1.5 mb-3 text-sm text-graphite">{live ? 'Showing now on the display board and customer pages.' : 'Shown on the display board and customer pages.'}</p>
      <textarea value={text} onChange={e => setText(e.target.value)} maxLength={200} rows={3} aria-label="Notice text" placeholder="Closed for prayer from 1:00 to 1:30 pm" className="field" />
      {error && <Notice tone="error" className="mt-2">{error}</Notice>}
      <div className="mt-2 flex gap-2">
        <button onClick={() => run(() => apiSetAnnouncement(text.trim()))} disabled={busy || !text.trim() || text.trim() === live} className="btn-primary flex-1">{live ? 'Update' : 'Publish'}</button>
        {live && <button onClick={() => run(apiClearAnnouncement)} disabled={busy} className="btn-secondary">Remove</button>}
      </div>
    </section>
  );
}
