import { useLanguage } from '../context/LanguageContext.jsx';
import { hoursNow } from '../utils/availability.js';
import { hourName } from '../utils/tokens.js';

const HEIGHT = 56;

/** A normal day at a glance, so people can pick a quiet time to come. */
export default function BusyHours({ hours }) {
  const { t, lang } = useLanguage();
  const known = Object.keys(hours || {}).map(Number);
  if (known.length < 3) return null;

  const from = Math.min(...known);
  const list = Array.from({ length: Math.max(...known) - from + 1 }, (_, i) => ({ hour: from + i, level: hours[from + i] || 0 }));
  const current = Number(hoursNow().slice(0, 2));
  const name = (h) => (lang === 'ur' ? `${h}:00` : hourName(h));
  // Hours without anyone are more likely closed than quiet.
  const quiet = list.filter(h => h.level > 0).sort((a, b) => a.level - b.level)[0];

  return (
    <section aria-label={t('Usual busy hours')} className="mt-10 max-w-lg">
      <div className="flex flex-wrap justify-between gap-x-4 text-sm">
        <h2 className="font-semibold">{t('Usual busy hours')}</h2>
        <span className="text-graphite">{t('Quietest around {time}', { time: name(quiet.hour) })}</span>
      </div>
      <div className="mt-2 flex items-end gap-1 border-b border-field-line" style={{ height: HEIGHT }}>
        {list.map(({ hour, level }) => (
          <span
            key={hour} title={name(hour)}
            className={`flex-1 rounded-t-[3px] ${hour === current ? 'bg-accent' : 'bg-ink/20'}`}
            style={{ height: Math.max(level ? 3 : 0, (level / 100) * HEIGHT) }}
          />
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-[13px] text-graphite">
        <span dir="ltr">{name(from)}</span>
        {current > from && current < from + list.length - 1 && <span className="text-accent font-semibold">{t('Now')}: <bdi>{name(current)}</bdi></span>}
        <span dir="ltr">{name(from + list.length - 1)}</span>
      </div>
    </section>
  );
}
