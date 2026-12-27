import { useEffect, useRef, useState } from 'react';
import { useLanguage } from '../context/LanguageContext.jsx';
import { useQueueState } from '../hooks/useQueueState.js';
import { useAppConfig } from '../hooks/useAppConfig.js';
import { useQueues } from '../hooks/useQueues.js';
import { announcedAt, calledFor, deskName, isPriorityTier, latestCalled, tokenCode, withStranded } from '../utils/tokens.js';
import { minutesToClose } from '../utils/availability.js';
import { useVoiceCalls, VOICE_CHOICES } from '../hooks/useVoiceCalls.js';
import LanguageButton from '../components/LanguageButton.jsx';
import { useNow } from '../components/LiveTimer.jsx';
import { Chip } from '../components/ui.jsx';

/** True for a while after someone touches the mouse, keyboard or screen. */
function useAttended(ms = 10_000) {
  const [attended, setAttended] = useState(true);
  useEffect(() => {
    let timer = setTimeout(() => setAttended(false), ms);
    const wake = () => { setAttended(true); clearTimeout(timer); timer = setTimeout(() => setAttended(false), ms); };
    const events = ['pointermove', 'pointerdown', 'keydown'];
    events.forEach(e => window.addEventListener(e, wake));
    return () => { clearTimeout(timer); events.forEach(e => window.removeEventListener(e, wake)); };
  }, [ms]);
  return attended;
}

/** Wall screen: the latest call as large as it can be, every other counter beside it. */
export default function Display() {
  const { state, tokens, announcement, loading, error } = useQueueState();
  const cfg = useAppConfig();
  const { services: active, labelOf } = useQueues();
  const { lang, dir, t, locale } = useLanguage();
  const attended = useAttended();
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

  const voice = useVoiceCalls({ called: list.filter(o => o.status === 'called'), labelOf, industry: cfg.industry, ready: !loading && known });

  // Pulse on a new call, but not for the one already up when the screen starts.
  const callKey = latest ? `${latest.id}:${announcedAt(latest)}` : '';
  useEffect(() => {
    if (loading) return undefined;
    const isNew = seen.current !== null && callKey && callKey !== seen.current;
    seen.current = callKey;
    if (!isNew) return undefined;
    setFlash(callKey);
    const id = setTimeout(() => setFlash(null), 4000);
    return () => clearTimeout(id);
  }, [callKey, loading]);

  // Other desks working on the same line as the number on screen.
  const beside = latest ? calledFor(list, latest.service).filter(o => o.id !== latest.id) : [];
  const others = services.filter(s => s.id !== latest?.service);
  const dense = others.length > 6;

  return (
    <div lang={lang} dir={dir} className="dark min-h-screen flex flex-col gap-4 p-4 lg:p-6 text-ink" style={{ background: 'linear-gradient(150deg, #172027, #10161b 45%, #1f1b1a)' }}>
      <header className="flex flex-wrap items-center justify-between gap-3 px-1">
        <div>
          <h1 className="text-2xl lg:text-3xl font-semibold tracking-[-0.02em]">{cfg.orgName}</h1>
          {cfg.location && <div className="text-graphite">{cfg.location}</div>}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {/* Set up once, then out of the way: the controls fade when nobody is at the screen. */}
          <div className={`flex items-center gap-2 transition-opacity duration-500 focus-within:opacity-100 ${attended ? '' : 'opacity-0'}`}>
            {voice.supported && (
              <select aria-label={t('Voice calls')} value={voice.choice} onChange={e => voice.choose(e.target.value)} className="field !w-auto text-sm font-semibold">
                {VOICE_CHOICES.map(([value, text]) => <option key={value} value={value}>{t(text)}</option>)}
              </select>
            )}
            <LanguageButton />
          </div>
          {voice.needsTouch && <Chip tone="warn" className="!text-base !px-3 !py-2">{t('Click the screen once to turn on the sound')}</Chip>}
          {voice.missingUrdu && attended && <Chip tone="warn" className="!text-sm !px-3 !py-2 !whitespace-normal">{t('This device has no Urdu voice installed')}</Chip>}
          {paused && <Chip tone="warn" className="!text-base !px-3 !py-2">{t('Queue paused')}</Chip>}
          {error && <Chip tone="warn" className="!text-base !px-3 !py-2">{t('Reconnecting')}</Chip>}
          <div dir="ltr" className="text-3xl lg:text-4xl font-semibold tracking-[-0.03em]">{new Date(now).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' })}</div>
        </div>
      </header>

      <main className="flex-1 grid lg:grid-cols-[1.45fr_1fr] gap-4 min-h-0">
        <section aria-live="polite" className={`panel p-6 lg:px-10 lg:py-6 flex flex-col justify-center ${flash && flash === callKey ? 'animate-called' : ''}`}>
          {latest ? (
            <>
              <div className="text-xl lg:text-3xl font-medium text-graphite">{t('Now serving')}</div>
              <div className="font-semibold leading-[0.95] tracking-[-0.05em] text-accent whitespace-nowrap" style={{ fontSize: `clamp(5rem, min(17vw, ${beside.length ? 27 : latest.desk ? 34 : 42}vh), 21rem)` }}>{tokenCode(latest, cfg.industry)}</div>
              <div className="mt-4 text-2xl lg:text-5xl leading-snug lg:leading-none font-semibold tracking-[-0.025em]">{t('Please go to {service}', { service: t(labelOf(latest.service)) })}</div>
              {latest.desk && <div className="mt-4 self-start rounded-panel bg-accent text-on-accent px-6 py-3 text-3xl lg:text-5xl leading-tight lg:leading-none font-semibold tracking-[-0.03em]"><bdi>{deskName(latest.desk, t)}</bdi></div>}
              {beside.length > 0 && (
                <ul className="mt-6 pt-5 border-t border-rule flex flex-wrap gap-x-12 gap-y-4">
                  {beside.slice(-5).map(o => (
                    <li key={o.id}>
                      <div className="text-3xl lg:text-5xl leading-tight lg:leading-none font-semibold tracking-[-0.04em]">{tokenCode(o, cfg.industry)}</div>
                      <div className="text-lg lg:text-xl text-graphite"><bdi>{o.desk ? deskName(o.desk, t) : t('At the counter')}</bdi></div>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <>
              <div className="text-4xl lg:text-7xl font-semibold tracking-[-0.03em]">{t(paused ? 'The queue is paused' : 'Welcome')}</div>
              <div className="mt-4 text-xl lg:text-3xl text-graphite"><bdi>{cfg.displayMessage || t('Your number will appear here when it is called.')}</bdi></div>
            </>
          )}
        </section>

        <section aria-label={t('Other counters')} className="panel overflow-hidden flex flex-col">
          <ul className={`flex-1 grid auto-rows-fr ${dense ? 'sm:grid-cols-2' : ''}`}>
            {others.map(s => {
              const here = calledFor(list, s.id);
              const called = here[here.length - 1];
              const count = waiting.filter(t => t.service === s.id).length;
              const closed = state?.pausedServices?.includes(s.id) ? 'Paused' : minutesToClose(s.workingHours) === 0 ? 'Closed' : null;
              return (
                <li key={s.id} className={`px-5 py-3 border-b border-rule ${dense ? '' : 'flex items-center justify-between gap-4'}`}>
                  <div className="min-w-0">
                    <div className="text-lg lg:text-xl font-semibold truncate">{t(s.title)}</div>
                    <div className="text-graphite">{!known ? '\u00a0' : closed && !count ? t(closed) : count ? t('{n} waiting', { n: count }) : t('No wait')}{here.length > 1 && `${t(', ')}${t('{n} desks', { n: here.length })}`}{here.length === 1 && called.desk && <>{t(', ')}<bdi>{deskName(called.desk, t)}</bdi></>}</div>
                  </div>
                  <div className={`font-semibold tracking-[-0.04em] leading-tight ${dense ? 'text-3xl' : 'text-4xl lg:text-5xl lg:leading-none'} ${called ? '' : 'text-ash'}`}>
                    {called ? tokenCode(called, cfg.industry) : !known ? '\u00a0' : closed ? '' : t('Free')}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      </main>

      <footer className="panel px-5 py-4 flex flex-wrap items-center justify-between gap-x-8 gap-y-2 text-lg lg:text-xl">
        <span className="font-medium"><bdi>{announcement?.message || (latest && cfg.displayMessage) || t('Follow your place from your phone with the link on your token.')}</bdi></span>
        {known && <span className="text-graphite whitespace-nowrap">{t('{n} waiting', { n: waiting.length })}{priority > 0 && `${t(', ')}${t('{n} priority', { n: priority })}`}</span>}
      </footer>
    </div>
  );
}
