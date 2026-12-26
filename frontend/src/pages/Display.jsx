import { useEffect, useRef, useState } from 'react';
import { useQueueState } from '../hooks/useQueueState.js';
import { useAppConfig } from '../hooks/useAppConfig.js';
import { useQueues } from '../hooks/useQueues.js';
import { isPriorityTier, latestCalled, tokenCode, withStranded } from '../utils/tokens.js';
import { useNow } from '../components/LiveTimer.jsx';
import { Chip } from '../components/ui.jsx';

/** Wall screen: the latest call as large as it can be, every other counter beside it. */
export default function Display() {
  const { state, tokens, announcement, loading, error } = useQueueState();
  const cfg = useAppConfig();
  const { services: active, labelOf } = useQueues();
  const now = useNow(1000);
  const [flash, setFlash] = useState(null);
  const seen = useRef(null);

  const list = Object.values(tokens || {});
  const services = withStranded(active, list, cfg.industry);
  const latest = latestCalled(list);
  const waiting = list.filter(t => t.status === 'waiting');
  const priority = waiting.filter(isPriorityTier).length;
  const paused = state?.status === 'paused';
  // Say nothing about counters until the queue has loaded once.
  const known = Boolean(state);

  // Pulse on a new call, but not for the one already up when the screen starts.
  const callKey = latest ? `${latest.id}:${latest.calledAt}` : '';
  useEffect(() => {
    if (loading) return undefined;
    const isNew = seen.current !== null && callKey && callKey !== seen.current;
    seen.current = callKey;
    if (!isNew) return undefined;
    setFlash(callKey);
    const id = setTimeout(() => setFlash(null), 4000);
    return () => clearTimeout(id);
  }, [callKey, loading]);

  const others = services.filter(s => s.id !== latest?.service);
  const dense = others.length > 6;

  return (
    <div className="dark min-h-screen flex flex-col gap-4 p-4 lg:p-6 text-ink" style={{ background: 'linear-gradient(115deg, #10161b 0 62%, #172027 62%)' }}>
      <header className="flex flex-wrap items-center justify-between gap-3 px-1">
        <div>
          <div className="text-2xl lg:text-3xl font-semibold tracking-[-0.02em]">{cfg.orgName}</div>
          {cfg.location && <div className="text-graphite">{cfg.location}</div>}
        </div>
        <div className="flex items-center gap-3">
          {paused && <Chip tone="warn" className="!text-base !px-3 !py-2">Queue paused</Chip>}
          {error && <Chip tone="warn" className="!text-base !px-3 !py-2">Reconnecting</Chip>}
          <div className="text-3xl lg:text-4xl font-semibold tracking-[-0.03em]">{new Date(now).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</div>
        </div>
      </header>

      <main className="flex-1 grid lg:grid-cols-[1.45fr_1fr] gap-4 min-h-0">
        <section aria-live="polite" className={`panel p-6 lg:p-10 flex flex-col justify-center ${flash && flash === callKey ? 'animate-called' : ''}`}>
          {latest ? (
            <>
              <div className="text-xl lg:text-3xl font-medium text-graphite">Now serving</div>
              <div className="font-semibold leading-[0.95] tracking-[-0.05em] text-accent whitespace-nowrap" style={{ fontSize: 'clamp(5rem, 17vw, 21rem)' }}>{tokenCode(latest, cfg.industry)}</div>
              <div className="mt-4 text-2xl lg:text-5xl font-semibold tracking-[-0.025em]">Please go to {labelOf(latest.service)}</div>
              {latest.note && <div className="mt-3 text-xl lg:text-2xl text-graphite">{latest.note}</div>}
            </>
          ) : (
            <>
              <div className="text-4xl lg:text-7xl font-semibold tracking-[-0.03em]">{paused ? 'The queue is paused' : 'Welcome'}</div>
              <div className="mt-4 text-xl lg:text-3xl text-graphite">{cfg.displayMessage || 'Your number will appear here when it is called.'}</div>
            </>
          )}
        </section>

        <section aria-label="Other counters" className="panel overflow-hidden flex flex-col">
          <ul className={`flex-1 grid auto-rows-fr ${dense ? 'sm:grid-cols-2' : ''}`}>
            {others.map(s => {
              const called = list.find(t => t.status === 'called' && t.service === s.id);
              const count = waiting.filter(t => t.service === s.id).length;
              const closed = state?.pausedServices?.includes(s.id);
              return (
                <li key={s.id} className={`px-5 py-3 border-b border-rule ${dense ? '' : 'flex items-center justify-between gap-4'}`}>
                  <div className="min-w-0">
                    <div className="text-lg lg:text-xl font-semibold truncate">{s.title}</div>
                    <div className="text-graphite">{!known ? '\u00a0' : closed ? 'Paused' : count ? `${count} waiting` : 'No wait'}</div>
                  </div>
                  <div className={`font-semibold tracking-[-0.04em] leading-tight ${dense ? 'text-3xl' : 'text-4xl lg:text-5xl'} ${called ? '' : 'text-ash'}`}>
                    {called ? tokenCode(called, cfg.industry) : known ? 'Free' : '\u00a0'}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      </main>

      <footer className="panel px-5 py-4 flex flex-wrap items-center justify-between gap-x-8 gap-y-2 text-lg lg:text-xl">
        <span className="font-medium">{announcement?.message || (latest && cfg.displayMessage) || 'Follow your place from your phone with the link on your token.'}</span>
        {known && <span className="text-graphite whitespace-nowrap">{waiting.length} {waiting.length === 1 ? 'person' : 'people'} waiting{priority > 0 && `, ${priority} priority`}</span>}
      </footer>
    </div>
  );
}
