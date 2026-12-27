import { useEffect, useRef, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import QRCode from 'qrcode';
import confetti from 'canvas-confetti';
import { useQueueState, useTokenLive } from '../hooks/useQueueState.js';
import { usePushNotification } from '../hooks/usePushNotification.js';
import { useQueues } from '../hooks/useQueues.js';
import { useAppConfig } from '../hooks/useAppConfig.js';
import { apiRequeueToken } from '../services/api.js';
import { getServiceLabel } from '../utils/industry.js';
import { apiError, formatMinutes, tokenCode, waitingFor } from '../utils/tokens.js';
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

function playAlertSound() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const at = ctx.currentTime + i * 0.12;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(0.18, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.25);
      osc.start(at);
      osc.stop(at + 0.3);
    });
  } catch { /* no audio */ }
}

const ordinal = (n) => {
  const tail = n % 100;
  if (tail >= 11 && tail <= 13) return `${n}th`;
  return `${n}${{ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'}`;
};

/** Paper copy: black on white, with the full link so it can be typed or scanned. */
function PrintableToken({ token, code, serviceLabel, cfg, qr }) {
  return (
    <div className="hidden print:block text-black text-center w-[300px] mx-auto border border-black p-6">
      <div className="text-lg font-bold">{cfg.orgName}</div>
      {cfg.location && <div className="text-sm">{cfg.location}</div>}
      <div className="mt-5 text-sm">{serviceLabel}{token.priority === 'priority' && ', priority'}</div>
      <div className="text-7xl font-bold leading-tight">{code}</div>
      <div className="text-xs">Issued {new Date(token.issuedAt).toLocaleString()}</div>
      {qr && <img src={qr} alt="" className="mx-auto mt-5 w-36 h-36" />}
      <div className="mt-2 text-xs">Scan to follow your place, or open</div>
      <div className="text-[10px] break-all">{window.location.href}</div>
    </div>
  );
}

function LineStrip({ ahead, serving, code, cfg }) {
  // Whoever is at the counter, the last few people ahead, then this customer.
  const near = ahead.slice(-3);
  const hidden = ahead.length - near.length;
  const cell = 'py-2.5 px-1 rounded-chip text-[13px] font-semibold text-center truncate';
  return (
    <section aria-label="The line" className="panel panel-pad">
      <div className="flex justify-between gap-3 text-sm">
        <span className="font-semibold">
          {ahead.length === 0 ? 'You are next' : `${ahead.length} ${ahead.length === 1 ? 'person' : 'people'} ahead of you`}
        </span>
        <span className="text-graphite">{serving ? `Serving ${tokenCode(serving, cfg.industry)}` : 'Nobody at the counter'}</span>
      </div>
      <div className="mt-3 grid grid-flow-col auto-cols-fr gap-1.5">
        {serving && <span className={`${cell} bg-success-soft text-success`}>{tokenCode(serving, cfg.industry)}</span>}
        {hidden > 0 && <span className={`${cell} text-graphite`}>+{hidden}</span>}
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
  const { token, error } = useTokenLive(id);
  const { state, tokens, error: queueError, loading: queueLoading } = useQueueState();
  const { permission, request, notify } = usePushNotification();
  const [qr, setQr] = useState(null);
  // On a desk screen the code is there to move the token to a phone.
  const [showQr, setShowQr] = useState(() => window.matchMedia('(min-width: 1024px)').matches);
  const [copied, setCopied] = useState(false);
  const [requeueing, setRequeueing] = useState(false);
  const [requeueError, setRequeueError] = useState(null);
  const [alertsHidden, setAlertsHidden] = useState(() => { try { return localStorage.getItem('queueless.notifDismissed') === '1'; } catch { return false; } });
  const prevStatus = useRef(null);
  const prevPosition = useRef(null);

  const list = Object.values(tokens || {});
  const serviceLabel = token ? getServiceLabel(token.service, cfg.industry) : '';
  const code = tokenCode(token, cfg.industry);

  // Live line when available, otherwise the count the server sent with the token.
  const line = token && !queueError && !queueLoading ? waitingFor(list, token.service) : [];
  const index = line.findIndex(t => t.number === token.number);
  const ahead = index >= 0 ? line.slice(0, index) : null;
  const aheadCount = ahead ? ahead.length : token?.peopleAhead ?? null;
  const position = token?.status === 'waiting' && aheadCount !== null ? aheadCount + 1 : null;
  const perPerson = services.find(s => s.id === token?.service)?.avgServiceSeconds || cfg.serviceSeconds?.[token?.service] || cfg.avgServiceSeconds || 180;

  useEffect(() => {
    QRCode.toDataURL(window.location.href, { width: 240, margin: 1 }).then(setQr).catch(() => {});
  }, []);

  useEffect(() => {
    if (token) saveToHistory(token, serviceLabel, code);
  }, [token?.id]);

  useEffect(() => {
    if (!token) return;
    const prev = prevStatus.current;
    prevStatus.current = token.status;
    if (prev && prev !== 'called' && token.status === 'called') {
      confetti({ particleCount: 90, spread: 75, origin: { y: 0.5 }, colors: ['#B2401C', '#23614A', '#C48C14'], disableForReducedMotion: true });
      playAlertSound();
      notify(`${code}: it is your turn`, `Please go to ${serviceLabel} now.`);
    }
  }, [token?.status]);

  // A heads-up shortly before the turn itself.
  useEffect(() => {
    if (position === null) return;
    const prev = prevPosition.current;
    prevPosition.current = position;
    if (prev === null || position >= prev) return;
    if (position === 1) notify(`${code}: you are next`, 'Please make your way to the counter.');
    else if (position === 2) notify(`${code}: almost your turn`, 'One person is ahead of you.');
  }, [position]);

  if (!token) {
    if (!error) return <Loading>Finding your token</Loading>;
    return (
      <div className="panel p-6 sm:p-8 max-w-lg mx-auto">
        <h1 className="page-title">{error === 'missing' ? 'We could not find this token' : 'Your token could not be loaded'}</h1>
        <p className="mt-2 text-graphite">
          {error === 'missing' ? 'The link may be wrong, or the queue was cleared for a new day.' : 'Check your connection. This page keeps trying on its own.'}
        </p>
        <Link to="/take" className="btn-primary mt-5">Take a new token</Link>
      </div>
    );
  }

  const { status } = token;
  const copyLink = async () => {
    try { await navigator.clipboard.writeText(window.location.href); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { setShowQr(true); }
  };
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(`My queue token is ${code} (${serviceLabel}): ${window.location.href}`)}`;
  const hideAlerts = () => { setAlertsHidden(true); try { localStorage.setItem('queueless.notifDismissed', '1'); } catch { /* storage blocked */ } };

  const requeue = async () => {
    setRequeueing(true);
    setRequeueError(null);
    try {
      const { token: next } = await apiRequeueToken(id);
      try { localStorage.setItem('queueless.myToken', JSON.stringify(next)); } catch { /* storage blocked */ }
      navigate(`/token/${next.id}`);
    } catch (e) {
      setRequeueError(apiError(e, 'This token is too old to put back in the queue.'));
      setRequeueing(false);
    }
  };

  return (
    <>
      <PrintableToken token={token} code={code} serviceLabel={serviceLabel} cfg={cfg} qr={qr} />
      <div className="max-w-[440px] lg:max-w-none mx-auto grid lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-3 lg:gap-5 items-start print:hidden">
        <section className="panel p-5 lg:p-10 text-center">
          <div className="flex justify-between items-center gap-2">
            <span className="font-semibold text-left">{serviceLabel}</span>
            <span className="flex gap-1.5"><TierChip token={token} /><TokenStatus status={status} /></span>
          </div>
          <h1 aria-label={`Your token is ${code}`} className={`mt-5 lg:mt-10 text-[88px] sm:text-[100px] lg:text-[190px] leading-none font-semibold tracking-[-0.05em] ${status === 'called' ? 'text-accent animate-called' : status === 'waiting' ? '' : 'text-ash'}`}>{code}</h1>
          <p className="mt-2 text-sm text-graphite">Your token{token.groupSize > 1 && `, group of ${token.groupSize}`}</p>

          {status === 'waiting' && (
            <div className="mt-4 pt-4 border-t border-rule grid grid-cols-2">
              <div className="border-r border-rule">
                <div className="label">Place in line</div>
                <div className="stat-value">{position === null ? '…' : ordinal(position)}</div>
              </div>
              <div>
                <div className="label">Estimated wait</div>
                <div className="stat-value">{position === null ? '…' : position === 1 ? 'Next up' : formatMinutes(aheadCount * perPerson)}</div>
              </div>
            </div>
          )}
          {status === 'called' && <p role="status" className="mt-4 pt-4 border-t border-rule text-xl font-semibold text-accent">Please go to {serviceLabel} now</p>}
          {status === 'served' && (
            <div className="mt-4 pt-4 border-t border-rule">
              <p className="text-lg font-semibold">Your visit is complete</p>
              <Link to={`/feedback/${id}`} className="btn-primary mt-4">Tell us how it went</Link>
            </div>
          )}
          {status === 'expired' && (
            <div className="mt-4 pt-4 border-t border-rule">
              <p className="text-lg font-semibold">This token has expired</p>
              <p className="mt-1 text-sm text-graphite">You can go back in the queue if it was called recently.</p>
              <div className="mt-4 flex justify-center gap-2">
                <button onClick={requeue} disabled={requeueing} className="btn-primary">{requeueing ? 'Asking…' : 'Rejoin the queue'}</button>
                <Link to="/take" className="btn-secondary">New token</Link>
              </div>
              {requeueError && <Notice tone="error" className="mt-3">{requeueError}</Notice>}
            </div>
          )}
        </section>

        <div className="space-y-3 min-w-0">
        {status === 'waiting' && ahead && (
          <LineStrip ahead={ahead} code={code} cfg={cfg} serving={list.find(t => t.status === 'called' && t.service === token.service)} />
        )}
        {status === 'waiting' && state?.status === 'paused' && <Notice>The queue is paused. Your place is saved.</Notice>}

        {status === 'waiting' && permission === 'default' && !alertsHidden && (
          <section className="panel panel-pad flex items-center gap-3">
            <Icon name="bell" size={20} />
            <div className="flex-1">
              <div className="text-sm font-semibold">Tell me when it is my turn</div>
              <div className="text-[13px] text-graphite">Works while this tab is open</div>
            </div>
            <button onClick={hideAlerts} className="btn-text">Not now</button>
            <button onClick={request} className="btn-secondary btn-sm">Turn on</button>
          </section>
        )}
        {status === 'waiting' && permission === 'granted' && <p className="text-[13px] text-center text-graphite">Alerts are on while this tab is open.</p>}

        {showQr && qr && (
          <div className="panel panel-pad text-center">
            <img src={qr} alt="QR code for this token" className="mx-auto w-44 h-44 rounded-control" />
            <p className="mt-2 text-[13px] text-graphite">Scan to open this token on another phone.</p>
          </div>
        )}
        <div className="grid grid-cols-2 gap-2">
          <button onClick={() => setShowQr(v => !v)} className="btn-secondary" aria-expanded={showQr}>{showQr ? 'Hide QR code' : 'Show QR code'}</button>
          <button onClick={() => window.print()} className="btn-secondary">Print</button>
          <button onClick={copyLink} className="btn-secondary">{copied ? 'Link copied' : 'Copy link'}</button>
          <a href={whatsapp} target="_blank" rel="noreferrer" className="btn-secondary">WhatsApp</a>
        </div>
        </div>
      </div>
    </>
  );
}
