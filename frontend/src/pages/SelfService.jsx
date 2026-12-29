import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import QRCode from 'qrcode';
import { useLanguage } from '../context/LanguageContext.jsx';
import { apiTakeToken, apiTokenStatus } from '../services/api.js';
import { refreshAppConfig, useAppConfig, useAppConfigReady } from '../hooks/useAppConfig.js';
import { useQueueState } from '../hooks/useQueueState.js';
import { useQueues } from '../hooks/useQueues.js';
import { REASON_LABEL } from '../utils/availability.js';
import { apiError, formatMinutes, serviceWaits, tokenCode } from '../utils/tokens.js';
import HolidayNotice from '../components/HolidayNotice.jsx';
import LanguageButton from '../components/LanguageButton.jsx';
import { useNow } from '../components/LiveTimer.jsx';
import PrintedToken from '../components/PrintedToken.jsx';
import QuestionFields, { allAnswered, answersFor } from '../components/QuestionFields.jsx';
import { Icon, Loading, Notice } from '../components/ui.jsx';

const IDLE_MS = 45_000;
const DONE_MS = 15_000;
// Printable width of common receipt rolls, inside the printer's own margins.
const PAPER = { 80: { page: '80mm 130mm', width: 70 }, 58: { page: '58mm 120mm', width: 48 } };

/** Runs `fn` once nobody has touched the screen for a while. */
function useIdle(active, ms, fn) {
  const latest = useRef(fn);
  latest.current = fn;
  useEffect(() => {
    if (!active) return undefined;
    let timer;
    const wake = () => { clearTimeout(timer); timer = setTimeout(() => latest.current(), ms); };
    const events = ['pointerdown', 'keydown', 'input'];
    wake();
    events.forEach(e => window.addEventListener(e, wake));
    return () => { clearTimeout(timer); events.forEach(e => window.removeEventListener(e, wake)); };
  }, [active, ms]);
}

/**
 * The screen at the entrance. One visitor after another uses it, so nothing
 * about a token is kept on the device and every step returns to the start.
 */
export default function SelfService() {
  const cfg = useAppConfig();
  const ready = useAppConfigReady();
  const { lang, dir, t, toggle } = useLanguage();
  const { services, labelOf } = useQueues();
  const { state, tokens, announcement, loading, error: liveError } = useQueueState();
  const [params] = useSearchParams();
  const paper = PAPER[params.get('paper') || '80'] || null;
  useNow(30_000);

  const [picked, setPicked] = useState(null);
  const [answers, setAnswers] = useState({});
  const [priority, setPriority] = useState(false);
  const [groupSize, setGroupSize] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(null);
  const homeLang = useRef(lang);

  const startOver = () => {
    setPicked(null); setAnswers({}); setPriority(false); setGroupSize(1); setError(null); setDone(null);
    if (lang !== homeLang.current) toggle();
  };
  useIdle(!submitting && !done && (picked !== null || lang !== homeLang.current), IDLE_MS, startOver);

  // The settings change now and then, and this page is never reloaded by hand.
  useEffect(() => {
    const id = setInterval(() => refreshAppConfig(true), 5 * 60_000);
    return () => clearInterval(id);
  }, []);

  if (!ready) return <Loading>{t('Loading services')}</Loading>;

  const paused = state?.pausedServices || [];
  const known = Boolean(!loading && !liveError && state);
  const offered = serviceWaits(services, Object.values(tokens || {}), cfg, priority)
    .map(s => ({ ...s, reason: paused.includes(s.id) ? 'paused' : s.reason }));
  const service = offered.find(s => s.id === picked) || null;
  const queuePaused = state?.status === 'paused';
  const emergency = picked === 'emergency';

  const submit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const token = await apiTakeToken(service.id, null, priority || emergency ? 'priority' : 'normal', groupSize, null, answersFor(service.questions, answers));
      const url = `${window.location.origin}/token/${token.id}`;
      const [qr, status] = await Promise.all([
        QRCode.toDataURL(url, { width: 320, margin: 1 }).catch(() => null),
        // Only for the line under the number, so the token never waits long for it.
        Promise.race([apiTokenStatus(token.id).catch(() => null), new Promise(r => setTimeout(r, 2500, null))]),
      ]);
      setDone({ token, url, qr, status });
    } catch (err) {
      if (err.response?.data?.code === 'ANSWERS') refreshAppConfig(true);
      setError(t(err.response?.status === 429
        ? 'Many people are taking tokens right now. Please wait a minute and try again.'
        : apiError(err, 'Your token could not be issued. Please ask the staff.')));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      {done && paper && (
        <>
          <style>{`@page { size: ${paper.page}; margin: 0; }`}</style>
          <PrintedToken token={done.token} code={tokenCode(done.token, cfg.industry)} serviceLabel={t(labelOf(done.token.service))} cfg={cfg} qr={done.qr} url={done.url} width={paper.width} />
        </>
      )}
      <div lang={lang} dir={dir} className="min-h-screen flex flex-col gap-5 p-5 lg:p-8 select-none print:hidden">
        <header className="flex items-center justify-between gap-4">
          <div>
            <div className="text-2xl lg:text-3xl font-semibold tracking-[-0.02em]">{cfg.orgName}</div>
            {cfg.location && <div className="text-graphite">{cfg.location}</div>}
          </div>
          <LanguageButton />
        </header>

        <main className="flex-1 flex flex-col">
          {done ? <Issued done={done} cfg={cfg} labelOf={labelOf} printing={Boolean(paper)} onDone={startOver} /> : service ? (
            <form onSubmit={submit} className="w-full max-w-3xl mx-auto my-auto space-y-6">
              <h1 className="text-4xl lg:text-5xl font-semibold tracking-[-0.03em]"><bdi>{t(service.title)}</bdi></h1>
              <div className="panel p-6 lg:p-8 space-y-7">
                <QuestionFields large questions={service.questions} answers={answers} onChange={(id, value) => setAnswers(a => ({ ...a, [id]: value }))} />
                {cfg.industry === 'restaurant' && (
                  <div role="radiogroup" aria-label={t('People in your group')}>
                    <span className="field-label">{t('People in your group')}</span>
                    <div className="flex flex-wrap gap-2">
                      {[1, 2, 3, 4, 5, 6, 7, 8].map(n => (
                        <button key={n} type="button" role="radio" aria-checked={groupSize === n} onClick={() => setGroupSize(n)} className="choice w-[60px] h-[60px] text-center text-xl font-semibold">{n}</button>
                      ))}
                    </div>
                  </div>
                )}
                {emergency ? <Notice tone="error">{t('Emergency tokens are always called first.')}</Notice> : (
                  <button type="button" role="checkbox" aria-checked={priority} onClick={() => setPriority(p => !p)} className="choice w-full p-5 flex items-center gap-4">
                    <span aria-hidden="true" className={`w-8 h-8 shrink-0 grid place-items-center rounded-chip border-2 ${priority ? 'bg-accent border-accent text-on-accent' : 'border-field-line'}`}>{priority && '✓'}</span>
                    <span>
                      <span className="block text-lg font-semibold">{t('I need priority service')}</span>
                      <span className="block text-graphite">{t('For elderly, disabled or pregnant customers, or a medical need.')}</span>
                    </span>
                  </button>
                )}
                {(service.reason || queuePaused) && <Notice>{t(queuePaused ? 'The queue is paused. You can take a token as soon as it opens again.' : REASON_LABEL[service.reason])}</Notice>}
                {error && <Notice tone="error">{error}</Notice>}
              </div>
              <div className="flex gap-3">
                <button type="button" onClick={startOver} disabled={submitting} className="btn-secondary min-h-[72px] px-8 text-xl">{t('Back')}</button>
                <button disabled={submitting || queuePaused || Boolean(service.reason) || !allAnswered(service.questions, answers)} className="btn-primary flex-1 min-h-[72px] text-xl">{t(submitting ? 'Getting your token…' : 'Get my token')}</button>
              </div>
            </form>
          ) : (
            <>
              <h1 className="text-4xl lg:text-6xl font-semibold tracking-[-0.035em]">{t('What do you need today?')}</h1>
              <p className="mt-2 mb-5 text-xl text-graphite">{t('Touch a service to take a token.')}</p>
              <HolidayNotice />
              {queuePaused && <Notice className="mb-4">{t('The queue is paused. You can take a token as soon as it opens again.')}</Notice>}
              <ul className="flex-1 grid sm:grid-cols-2 xl:grid-cols-3 gap-4 auto-rows-[minmax(120px,240px)]">
                {offered.map(s => {
                  const off = queuePaused || (Boolean(s.reason) && s.reason !== 'full' && s.reason !== 'closing');
                  return (
                    <li key={s.id}>
                      <button onClick={() => setPicked(s.id)} disabled={off} className="panel w-full h-full p-6 text-start flex flex-col justify-between gap-3 disabled:opacity-50 enabled:active:bg-accent-soft">
                        <span>
                          <span className="block text-2xl lg:text-3xl font-semibold leading-tight tracking-[-0.02em]"><bdi>{t(s.title)}</bdi></span>
                          {s.desc && <span className="block mt-1 text-graphite">{t(s.desc)}</span>}
                        </span>
                        <span className="text-lg font-medium text-graphite">
                          {s.reason ? t(REASON_LABEL[s.reason]) : !known ? '' : s.count ? `${t('{n} waiting', { n: s.count })}${t(', ')}${t('about {time}', { time: formatMinutes(s.waitSeconds, t) })}` : t('No wait')}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </main>
        {announcement?.message && <footer className="panel px-5 py-4 text-lg font-medium flex items-center gap-3"><Icon name="message" /><bdi>{announcement.message}</bdi></footer>}
      </div>
    </>
  );
}

/** The number, printed and on screen, for a few seconds. */
function Issued({ done, cfg, labelOf, printing, onDone }) {
  const { t } = useLanguage();
  const { token, qr, status } = done;
  const finish = useRef(onDone);
  finish.current = onDone;

  useEffect(() => {
    // Two frames, so the paper copy with its picture is drawn first. The page
    // stands still while a print window is open, and the countdown starts after it.
    let timer;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        if (printing) window.print();
        timer = setTimeout(() => finish.current(), DONE_MS);
      });
    });
    return () => { cancelAnimationFrame(frame); clearTimeout(timer); };
  }, [printing]);

  const ahead = status?.status === 'waiting' ? status.peopleAhead : null;
  return (
    <section role="status" className="panel my-auto w-full max-w-4xl mx-auto p-8 lg:p-12 grid sm:grid-cols-[1fr_auto] gap-8 items-center">
      <div>
        <div className="text-2xl text-graphite">{t('Your token')}</div>
        <div className="text-[96px] lg:text-[150px] leading-none font-semibold tracking-[-0.05em] text-accent whitespace-nowrap">{tokenCode(token, cfg.industry)}</div>
        <div className="mt-3 text-2xl lg:text-3xl font-semibold"><bdi>{t(labelOf(token.service))}</bdi></div>
        {ahead !== null && <div className="mt-1 text-xl text-graphite">{ahead === 0 ? t('You are next') : ahead === 1 ? t('1 person ahead of you') : t('{n} people ahead of you', { n: ahead })}</div>}
        <div className="mt-5 text-xl font-medium">{t(printing ? 'Please take your printed token.' : 'Please remember your number, or scan the code.')}</div>
        <button onClick={onDone} className="btn-primary mt-6 min-h-[64px] px-10 text-xl">{t('Done')}</button>
      </div>
      {qr && (
        <div className="text-center">
          <img src={qr} alt={t('QR code for this token')} className="w-56 h-56 mx-auto rounded-control" />
          <p className="mt-3 text-graphite max-w-56">{t('Scan to follow your place on your phone.')}</p>
        </div>
      )}
    </section>
  );
}
