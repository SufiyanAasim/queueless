import { useState } from 'react';
import { apiStartAutoMode, apiStopAutoMode } from '../services/api.js';
import { apiError } from '../utils/tokens.js';
import { useNow } from './LiveTimer.jsx';
import { Chip, Notice } from './ui.jsx';

/** Calls the next token on a timer the server works out from past waits. */
export default function AutoModePanel({ services, state, onChange }) {
  const auto = state?.autoMode;
  const on = Boolean(auto?.enabled && auto.intervalSeconds);
  const paused = state?.status === 'paused';
  const now = useNow(1000);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  // Counted from when the server started its timer, so every screen agrees.
  const into = on && auto.startedAt ? Math.floor((now - auto.startedAt) / 1000) % auto.intervalSeconds : 0;
  const left = on ? auto.intervalSeconds - Math.max(0, into) : 0;

  const toggle = async () => {
    setBusy(true);
    setError(null);
    try {
      await (on ? apiStopAutoMode() : apiStartAutoMode(services.map(s => s.id)));
      await onChange();
    } catch (e) {
      setError(apiError(e, 'Auto mode could not be changed.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel panel-pad">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Auto mode</h2>
        <Chip tone={on ? 'success' : ''}>{on ? 'On' : 'Off'}</Chip>
      </div>
      <p className="mt-1.5 text-sm text-graphite">
        {on ? `Calls the next token at every counter each ${auto.intervalSeconds} seconds.` : 'Calls tokens on a timer set from your past waiting times.'}
      </p>
      {on && !paused && (
        <div className="mt-3">
          <div className="h-1.5 rounded-chip bg-hover overflow-hidden">
            <div className="h-full bg-success" style={{ width: `${(into / auto.intervalSeconds) * 100}%` }} />
          </div>
          <div className="mt-1.5 text-[13px] text-graphite">Next call in {left}s</div>
        </div>
      )}
      {paused && <p className="mt-2 text-[13px] text-warn font-medium">Waits until the queue is resumed.</p>}
      {error && <Notice tone="error" className="mt-3">{error}</Notice>}
      <button onClick={toggle} disabled={busy || (paused && !on)} className="btn-secondary w-full mt-3">
        {busy ? 'Working…' : on ? 'Stop auto mode' : 'Start auto mode'}
      </button>
    </section>
  );
}
