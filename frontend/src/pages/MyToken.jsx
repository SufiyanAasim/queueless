import { useEffect, useRef, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import QRCode from 'qrcode';
import confetti from 'canvas-confetti';
import { useQueueState, useTokenLive } from '../hooks/useQueueState.js';
import { usePushNotification } from '../hooks/usePushNotification.js';
import { useQueues } from '../hooks/useQueues.js';
import { useAppConfig } from '../hooks/useAppConfig.js';
import { useLanguage } from '../context/LanguageContext.jsx';
import { apiDelayToken, apiRequeueToken, apiReturnToken } from '../services/api.js';
import { playChime } from '../utils/sound.js';
import { getServiceLabel } from '../utils/industry.js';
import { apiError, calledFor, deskName, desksFor, formatMinutes, isPriorityTier, latestCalled, tokenCode, waitingFor } from '../utils/tokens.js';
import { Icon, Loading, Notice, TierChip, TokenStatus } from '../components/ui.jsx';

function saveToHistory(token, serviceLabel, code) {
  try {
    const key = 'queueless.tokenHistory';
    const existing = JSON.parse(localStorage.getItem(key) || '[]');
    if (existing.some(t => t.id === token.id)) return;
    existing.unshift({ id: token.id, number: token.number, code, service: token.service, serviceLabel, issuedAt: token.issuedAt });
    localStorage.setItem(key, JSON.stringify(existing.slice(0, 50)));
  } catch { /* storage blocked */ }
}

const ordinal = (n, lang) => {
  if (lang === 'ur') return String(n);
  const tail = n % 100;
  if (tail >= 11 && tail <= 13) return `${n}th`;
  return `${n}${{ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'}`;
};

/** Paper copy: black on white, with the full link so it can be typed or scanned. */
function PrintableToken({ token, code, serviceLabel, cfg, qr }) {
  const { t, locale } = useLanguage();
  return (
    <div className="hidden print:block text-black text-center w-[300px] mx-auto border border-black p-6">
      <div className="text-lg font-bold">{cfg.orgName}</div>
      {cfg.location && <div className="text-sm">{cfg.location}</div>}
      <div className="mt-5 text-sm">{serviceLabel}{token.priority === 'priority' && `${t(', ')}${t('Priority')}`}</div>
      <div className="text-7xl font-bold leading-tight">{code}</div>
      <div className="text-xs">{t('Issued {time}', { time: new Date(token.issuedAt).toLocaleString(locale) })}</div>
      {qr && <img src={qr} alt="" className="mx-auto mt-5 w-36 h-36" />}
      <div className="mt-2 text-xs">{t('Scan to follow your place, or open')}</div>
      <div className="text-[10px] break-all" dir="ltr">{window.location.href}</div>
    </div>
  );
}

function LineStrip({ ahead, serving, code, cfg }) {
  const { t: tr } = useLanguage();
  // Whoever is at the counter, the last few people ahead, then this customer.
  const near = ahead.slice(-3);
  const hidden = ahead.length - near.length;
  const cell = 'py-2.5 px-1 rounded-chip text-[13px] font-semibold text-center truncate';
  return (
    <section aria-label={tr('The line')} className="panel panel-pad">
      <div className="flex justify-between gap-3 text-sm">
        <span className="font-semibold">
          {ahead.length === 0 ? tr('You are next') : ahead.length === 1 ? tr('1 person ahead of you') : tr('{n} people ahead of you', { n: ahead.length })}
        </span>
        <span className="text-graphite">{serving ? tr('Serving {code}', { code: tokenCode(serving, cfg.industry) }) : tr('Nobody at the counter')}</span>
      </div>
      <div className="mt-3 grid grid-flow-col auto-cols-fr gap-1.5">
        {serving && <span className={`${cell} bg-success-soft text-success`}>{tokenCode(serving, cfg.industry)}</span>}
        {hidden > 0 && <span className={`${cell} text-graphite`} dir="ltr">+{hidden}</span>}
        {near.map(t => <span key={t.id} className={`${cell} tile`}>{tokenCode(t, cfg.industry)}</span>)}
        <span className={`${cell} bg-accent text-on-accent`}>{code}</span>
      </div>
    </section>
  );
}

export default function MyToken() {
  const { id } = useParams();
  // Keyed by id: after a re-queue nothing from the old ticket is carried over.
  return <TokenView key={id} id={id} />;
}

function TokenView({ id }) {
  const navigate = useNavigate();
  const cfg = useAppConfig();
  const { services } = useQueues();
  const { t, lang } = useLanguage();
  const { token, error, update } = useTokenLive(id);
  const { state, tokens, error: queueError, loading: queueLoading } = useQueueState();
  const { permission, request, notify } = usePushNotification();
  const [qr, setQr] = useState(null);
  // On a desk screen the code is there to move the token to a phone.
  const [showQr, setShowQr] = useState(() => window.matchMedia('(min-width: 1024px)').matches);
  const [copied, setCopied] = useState(false);
  const [requeueing, setRequeueing] = useState(false);
  const [requeueError, setRequeueError] = useState(null);
  const [moving, setMoving] = useState(false);
  const [moved, setMoved] = useState(null);
  const [alertsHidden, setAlertsHidden] = useState(() => { try { return localStorage.getItem('queueless.notifDismissed') === '1'; } catch { return false; } });
  const prevStatus = useRef(null);
  const prevPosition = useRef(null);
  const prevRecall = useRef(undefined);

  const list = Object.values(tokens || {});
  const serviceLabel = token ? t(getServiceLabel(token.service, cfg.industry)) : '';
  const code = tokenCode(token, cfg.industry);

  // Live line when available, otherwise the count the server sent with the token.
  const line = token && !queueError && !queueLoading ? waitingFor(list, token.service, cfg, state) : [];
  const index = line.findIndex(o => o.number === token.number);
  const ahead = index >= 0 ? line.slice(0, index) : null;
  // Who would go first if this customer is running late.
  const behind = index >= 0 ? line.slice(index + 1).filter(o => isPriorityTier(o) === isPriorityTier(token)).length : 0;
  const aheadCount = ahead ? ahead.length : token?.peopleAhead ?? null;
  const position = token?.status === 'waiting' && aheadCount !== null ? aheadCount + 1 : null;
  const perPerson = services.find(s => s.id === token?.service)?.avgServiceSeconds || cfg.serviceSeconds?.[token?.service] || cfg.avgServiceSeconds || 180;
  const waitSeconds = token ? (aheadCount * perPerson) / desksFor(list, token.service) : 0;
  // Where to walk to: the counter, and the desk when it has several.
  const place = token ? [serviceLabel, token.desk && deskName(token.desk, t)].filter(Boolean).join(t(', ')) : '';

  useEffect(() => {
    QRCode.toDataURL(window.location.href, { width: 240, margin: 1 }).then(setQr).catch(() => {});
  }, []);

  useEffect(() => {
    if (token) saveToHistory(token, getServiceLabel(token.service, cfg.industry), code);
  }, [token?.id]);

  useEffect(() => {
    if (!token) return;
    const prev = prevStatus.current;
    prevStatus.current = token.status;
    if (prev && prev !== 'called' && token.status === 'called') {
      confetti({ particleCount: 90, spread: 75, origin: { y: 0.5 }, colors: ['#B2401C', '#23614A', '#C48C14'], disableForReducedMotion: true });
      playChime();
      notify(t('{code}: it is your turn', { code }), t('Please go to {service} now', { service: place }));
    }
  }, [token?.status]);

  // Staff called the same number again.
  useEffect(() => {
    if (!token) return;
    const prev = prevRecall.current;
    prevRecall.current = token.recalledAt;
    if (prev === undefined || !token.recalledAt || prev === token.recalledAt) return;
    playChime();
    notify(t('{code}: you are being called again', { code }), t('Please go to {service} now', { service: place }));
  }, [token?.id, token?.recalledAt]);

  // A heads-up shortly before the turn itself.
  useEffect(() => {
    if (position === null) return;
    const prev = prevPosition.current;
    prevPosition.current = position;
    if (prev === null || position >= prev) return;
    setMoved(null);
    if (position === 1) notify(t('{code}: you are next', { code }), t('Please make your way to the counter.'));
    else if (position === 2) notify(t('{code}: almost your turn', { code }), t('1 person ahead of you'));
  }, [position]);

  if (!token) {
    if (!error) return <Loading>{t('Finding your token')}</Loading>;
    return (
      <div className="panel p-6 sm:p-8 max-w-lg mx-auto">
        <h1 className="page-title">{t(error === 'missing' ? 'We could not find this token' : 'Your token could not be loaded')}</h1>
        <p className="mt-2 text-graphite">
          {t(error === 'missing' ? 'The link may be wrong, or the queue was cleared for a new day.' : 'Check your connection. This page keeps trying on its own.')}
        </p>
        <Link to="/take" className="btn-primary mt-5">{t('Take a new token')}</Link>
      </div>
    );
  }

  const { status } = token;
  const copyLink = async () => {
    try { await navigator.clipboard.writeText(window.location.href); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { setShowQr(true); }
  };
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(t('My queue token is {code} ({service}): {link}', { code, service: serviceLabel, link: window.location.href }))}`;
  const hideAlerts = () => { setAlertsHidden(true); try { localStorage.setItem('queueless.notifDismissed', '1'); } catch { /* storage blocked */ } };

  const requeue = async () => {
    setRequeueing(true);
    setRequeueError(null);
    try {
      const { token: next } = await apiRequeueToken(id);
      try { localStorage.setItem('queueless.myToken', JSON.stringify(next)); } catch { /* storage blocked */ }
      navigate(`/token/${next.id}`);
    } catch (e) {
      setRequeueError(t(apiError(e, 'This token is too old to put back in the queue.')));
      setRequeueing(false);
    }
  };

  const comeBack = async () => {
    setRequeueing(true);
    setRequeueError(null);
    try { update((await apiReturnToken(id)).token); }
    catch (e) { setRequeueError(t(apiError(e, 'Your place could not be changed. Please try again.'))); }
    finally { setRequeueing(false); }
  };

  const moveBack = async () => {
    setMoving(true);
    try {
      const { passed, token: next } = await apiDelayToken(id);
      update(next);
      setMoved(['success', passed === 1 ? t('Done. One person goes before you now.') : t('Done. {n} people go before you now.', { n: passed })]);
    } catch (e) {
      setMoved(['error', t(apiError(e, 'Your place could not be changed. Please try again.'))]);
    } finally {
      setMoving(false);
    }
  };

  return (
    <>
      <PrintableToken token={token} code={code} serviceLabel={serviceLabel} cfg={cfg} qr={qr} />
      <div className="max-w-[440px] lg:max-w-none mx-auto grid lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-3 lg:gap-5 items-start print:hidden">
        <section className="panel p-5 lg:p-10 text-center">
          <div className="flex justify-between items-center gap-2">
            <span className="font-semibold text-start">{serviceLabel}</span>
            <span className="flex gap-1.5"><TierChip token={token} /><TokenStatus status={token.missed ? 'missed' : status} /></span>
          </div>
          <h1 aria-label={t('Your token is {code}', { code })} className={`mt-5 lg:mt-10 text-[88px] sm:text-[100px] lg:text-[190px] leading-none font-semibold tracking-[-0.05em] ${status === 'called' ? 'text-accent animate-called' : status === 'waiting' ? '' : 'text-ash'}`}>{code}</h1>
          <p className="mt-2 text-sm text-graphite">{t('Your token')}{token.groupSize > 1 && `${t(', ')}${t('group of {n}', { n: token.groupSize })}`}</p>

          {status === 'waiting' && (
            <div className="mt-4 pt-4 border-t border-rule grid grid-cols-2">
              <div className="border-e border-rule">
                <div className="label">{t('Place in line')}</div>
                <div className="stat-value">{position === null ? '…' : ordinal(position, lang)}</div>
              </div>
              <div>
                <div className="label">{t('Estimated wait')}</div>
                <div className="stat-value">{position === null ? '…' : position === 1 ? t('Any moment') : formatMinutes(waitSeconds, t)}</div>
              </div>
            </div>
          )}
          {status === 'called' && <p role="status" className="mt-4 pt-4 border-t border-rule text-xl font-semibold text-accent">{t('Please go to {service} now', { service: place })}{token.recalledAt && <span className="block mt-1 text-sm text-graphite font-medium">{t('This is another call for your number.')}</span>}</p>}
          {status === 'served' && (
            <div className="mt-4 pt-4 border-t border-rule">
              <p className="text-lg font-semibold">{t('Your visit is complete')}</p>
              <Link to={`/feedback/${id}`} className="btn-primary mt-4">{t('Tell us how it went')}</Link>
            </div>
          )}
          {status === 'expired' && (
            <div className="mt-4 pt-4 border-t border-rule">
              <p className="text-lg font-semibold">{t(token.missed ? 'You missed your call' : 'This token has expired')}</p>
              <p className="mt-1 text-sm text-graphite">{t(token.canReturn ? 'If you are here now, go back in line with the same number. Up to three people go before you.' : 'You can go back in the queue if it was called recently.')}</p>
              <div className="mt-4 flex justify-center gap-2">
                <button onClick={token.canReturn ? comeBack : requeue} disabled={requeueing} className="btn-primary">{t(requeueing ? 'Asking…' : token.canReturn ? 'I am here now' : 'Rejoin the queue')}</button>
                <Link to="/take" className="btn-secondary">{t('New token')}</Link>
              </div>
              {requeueError && <Notice tone="error" className="mt-3">{requeueError}</Notice>}
            </div>
          )}
        </section>

        <div className="space-y-3 min-w-0">
        {status === 'waiting' && ahead && (
          <LineStrip ahead={ahead} code={code} cfg={cfg} serving={latestCalled(calledFor(list, token.service))} />
        )}
        {status === 'waiting' && state?.status === 'paused' && <Notice>{t('The queue is paused. Your place is saved.')}</Notice>}

        {status === 'waiting' && moved && <Notice tone={moved[0]}>{moved[1]}</Notice>}
        {status === 'waiting' && behind > 0 && token.delaysLeft > 0 && (
          <section className="panel panel-pad flex items-center gap-3">
            <Icon name="clock" size={20} />
            <div className="flex-1">
              <div className="text-sm font-semibold">{t('Running late?')}</div>
              <div className="text-[13px] text-graphite">
                {behind === 1 ? t('Let the next person go first. You keep your number.') : t('Let the next {n} people go first. You keep your number.', { n: Math.min(3, behind) })}
              </div>
            </div>
            <button onClick={moveBack} disabled={moving} className="btn-secondary btn-sm">{t(moving ? 'Asking…' : 'Move me back')}</button>
          </section>
        )}

        {status === 'waiting' && permission === 'default' && !alertsHidden && (
          <section className="panel panel-pad flex items-center gap-3">
            <Icon name="bell" size={20} />
            <div className="flex-1">
              <div className="text-sm font-semibold">{t('Tell me when it is my turn')}</div>
              <div className="text-[13px] text-graphite">{t('Works while this tab is open')}</div>
            </div>
            <button onClick={hideAlerts} className="btn-text">{t('Not now')}</button>
            <button onClick={request} className="btn-secondary btn-sm">{t('Turn on')}</button>
          </section>
        )}
        {status === 'waiting' && permission === 'granted' && <p className="text-[13px] text-center text-graphite">{t('Alerts are on while this tab is open.')}</p>}

        {showQr && qr && (
          <div className="panel panel-pad text-center">
            <img src={qr} alt={t('QR code for this token')} className="mx-auto w-44 h-44 rounded-control" />
            <p className="mt-2 text-[13px] text-graphite">{t('Scan to open this token on another phone.')}</p>
          </div>
        )}
        <div className="grid grid-cols-2 gap-2">
          <button onClick={() => setShowQr(v => !v)} className="btn-secondary" aria-expanded={showQr}>{t(showQr ? 'Hide QR code' : 'Show QR code')}</button>
          <button onClick={() => window.print()} className="btn-secondary">{t('Print')}</button>
          <button onClick={copyLink} className="btn-secondary">{t(copied ? 'Link copied' : 'Copy link')}</button>
          <a href={whatsapp} target="_blank" rel="noreferrer" className="btn-secondary">WhatsApp</a>
        </div>
        </div>
      </div>
    </>
  );
}
