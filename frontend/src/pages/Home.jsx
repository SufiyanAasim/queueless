import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import { useLanguage } from '../context/LanguageContext.jsx';
import { useQueueState } from '../hooks/useQueueState.js';
import { useQueues } from '../hooks/useQueues.js';
import { useAppConfig } from '../hooks/useAppConfig.js';
import { formatMinutes, latestCalled, serviceWaits, tokenCode } from '../utils/tokens.js';
import { REASON_LABEL } from '../utils/availability.js';
import BusyHours from '../components/BusyHours.jsx';
import { useNow } from '../components/LiveTimer.jsx';
import { Chip } from '../components/ui.jsx';

const SHOWN = 5;

export default function Home() {
  const cfg = useAppConfig();
  const { t } = useLanguage();
  const { services } = useQueues();
  const { state, tokens, loading, error } = useQueueState();
  const [qr, setQr] = useState(null);
  useNow(30_000);

  useEffect(() => {
    // Dark on white in both themes: some phone cameras cannot read an inverted code.
    QRCode.toDataURL(`${window.location.origin}/take`, { width: 176, margin: 1 }).then(setQr).catch(() => {});
  }, []);

  const known = Boolean(!loading && !error && state);
  const list = Object.values(tokens || {});
  const paused = state?.status === 'paused';
  const serving = latestCalled(list);
  const waits = serviceWaits(services, list, cfg);
  const total = list.filter(t => t.status === 'waiting').length;
  // Busiest first when they do not all fit.
  const shown = waits.length > SHOWN ? [...waits].sort((a, b) => b.count - a.count).slice(0, SHOWN) : waits;

  return (
    <div className="my-auto grid lg:grid-cols-[1.15fr_1fr] gap-8 lg:gap-16 xl:gap-24 items-center">
      <div>
        <h1 className="text-[40px] sm:text-[56px] lg:text-[64px] xl:text-[80px] 2xl:text-[96px] leading-[1.01] font-semibold tracking-[-0.04em]">
          {t('Take a token. Skip the waiting room.')}
        </h1>
        <p className="mt-5 xl:mt-7 text-lg xl:text-xl text-graphite leading-relaxed max-w-lg">
          {t('Join the queue from your phone, watch your place move, and walk up when your number is called.')}
        </p>
        <div className="mt-7 flex flex-wrap gap-2.5">
          <Link to="/take" className="btn-primary btn-lg">{t('Take a token')}</Link>
          <Link to="/book" className="btn-secondary btn-lg">{t('Book a visit')}</Link>
        </div>
        <p className="mt-4 text-sm text-graphite">
          {t('Free, with no app and no sign in.')} <Link to="/lookup" className="link">{t('I already have a token')}</Link>
        </p>
        <BusyHours hours={cfg.busyHours} />
      </div>

      <section aria-label={t('The queue right now')} className="panel p-5 sm:p-6 xl:p-8">
        <div className="flex items-center justify-between">
          <h2 className="section-title">{t('Right now')}</h2>
          {known && <Chip tone={paused ? 'warn' : 'success'}>{t(paused ? 'Paused' : 'Open')}</Chip>}
        </div>
        {(loading || known) && <div className="mt-4 flex items-end justify-between gap-4">
          <div>
            <div className="label">{t('Now serving')}</div>
            <div className={`font-semibold leading-none tracking-[-0.045em] text-[64px] sm:text-[84px] xl:text-[104px] ${serving ? 'text-accent' : 'text-ash'}`}>
              {serving ? tokenCode(serving, cfg.industry) : known ? t('None') : '\u00a0'}
            </div>
          </div>
          <div className="text-end pb-1">
            <div className="label">{t('Waiting')}</div>
            <div className="text-[40px] font-semibold leading-none tracking-[-0.03em]">{known ? total : '\u00a0'}</div>
          </div>
        </div>}
        {!loading && !known && <p className="mt-4 text-sm text-graphite">{t('Live figures are not available right now. You can still take a token.')}</p>}
        <ul className="mt-5 border-t border-rule rows">
          {shown.map(s => (
            <li key={s.id} className="flex items-baseline gap-3 py-2.5 xl:py-3.5">
              <span className="flex-1 font-semibold">{t(s.title)}</span>
              {s.count > 0 && <span className="text-sm text-graphite">{t('{n} waiting', { n: s.count })}</span>}
              <span className="text-sm min-w-24 text-end">{!known ? '' : state.pausedServices?.includes(s.id) ? t('Paused') : s.reason ? t(REASON_LABEL[s.reason]) : s.count ? t('about {time}', { time: formatMinutes(s.waitSeconds, t) }) : t('No wait')}</span>
            </li>
          ))}
        </ul>
        {waits.length > SHOWN && (
          <Link to="/take" className="link text-sm inline-block pt-1">{t('See all {n} services', { n: waits.length })}</Link>
        )}
        {qr && (
          <div className="mt-4 pt-4 border-t border-rule hidden sm:flex items-center gap-4">
            <img src={qr} alt={t('QR code that opens the token page')} className="w-[76px] h-[76px] rounded-control" />
            <div>
              <div className="font-semibold">{t('Scan to join from your phone')}</div>
              <div className="text-sm text-graphite">{t('Point the camera here to pick a service.')}</div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
