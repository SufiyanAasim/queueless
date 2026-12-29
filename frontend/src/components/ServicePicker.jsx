import { useLanguage } from '../context/LanguageContext.jsx';
import { useAppConfig } from '../hooks/useAppConfig.js';
import { hoursToday, REASON_LABEL } from '../utils/availability.js';
import { formatMinutes } from '../utils/tokens.js';
import { Chip } from './ui.jsx';

/** One-of-many service list. Waits are shown when the services carry them. */
export default function ServicePicker({ services, value, onChange, paused = [], showWaits = false }) {
  const { t } = useLanguage();
  const cfg = useAppConfig();
  return (
    <fieldset className="panel p-1.5">
      <legend className="sr-only">{t('Service')}</legend>
      <div className={`grid gap-0.5 ${services.length > 6 ? 'sm:grid-cols-2' : 'xl:grid-cols-2'}`}>
        {services.map(s => {
          const reason = paused.includes(s.id) ? 'paused' : s.reason;
          const closed = Boolean(reason);
          const on = value === s.id;
          const hours = hoursToday(s, cfg);
          return (
            <label key={s.id} className={`flex items-center gap-3 min-h-[58px] lg:min-h-[76px] px-3 lg:px-4 py-2 rounded-control ${on ? 'bg-accent-soft' : ''} ${closed ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer hover:bg-hover'}`}>
              <input type="radio" name="service" checked={on} disabled={closed} onChange={() => onChange(s.id)} className="w-[18px] h-[18px] shrink-0" />
              <span className="flex-1 min-w-0">
                <span className="block font-semibold leading-snug">{t(s.title)}</span>
                {s.desc && <span className="block text-[13px] text-graphite leading-snug">{t(s.desc)}</span>}
                {hours && <span className="block text-[13px] text-graphite leading-snug">{hours.closed ? t('Closed today') : t('Open {from} to {to}', { from: hours.open, to: hours.close })}</span>}
              </span>
              {closed ? <Chip tone="warn">{t(REASON_LABEL[reason])}</Chip> : showWaits && (
                <span className="text-end text-sm whitespace-nowrap">
                  <span className="block font-semibold">{s.count ? formatMinutes(s.waitSeconds, t) : t('No wait')}</span>
                  {s.count > 0 && <span className="block text-[13px] text-graphite">{t('{n} waiting', { n: s.count })}</span>}
                </span>
              )}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
