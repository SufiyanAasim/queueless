import { useLanguage } from '../context/LanguageContext.jsx';
import { hoursNow } from '../utils/availability.js';
import { hourName } from '../utils/tokens.js';

const HEIGHT = 56;
const NOW = 'text-accent font-semibold';

/** A normal day at a glance, so people can pick a quiet time to come. */
export default function BusyHours({ hours }) {
  const { t, lang, dir } = useLanguage();
  const known = Object.keys(hours || {}).map(Number);
  if (known.length < 3) return null;

  const from = Math.min(...known);
  const list = Array.from({ length: Math.max(...known) - from + 1 }, (_, i) => ({ hour: from + i, level: hours[from + i] || 0 }));
  const current = Number(hoursNow().slice(0, 2));
  // The label for this hour stands under its own bar. An end label that would touch it is hidden.
  const last = list.length - 1;
  const at = list.findIndex(h => h.hour === current);
  const middle = (i) => (i + 0.5) / list.length;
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
      <div className="relative mt-1.5 flex justify-between text-[13px] text-graphite">
        {[0, last].map(i => (
          <span key={i} className={at === i ? NOW : at >= 0 && Math.abs(middle(at) - middle(i)) < 0.25 ? 'invisible' : ''}>
            {at === i && `${t('Now')}: `}<bdi dir="ltr">{name(list[i].hour)}</bdi>
          </span>
        ))}
        {at > 0 && at < last && (
          <span className={`absolute whitespace-nowrap ${NOW}`} style={{ insetInlineStart: `${middle(at) * 100}%`, transform: `translateX(${dir === 'rtl' ? 50 : -50}%)` }}>
            {t('Now')}: <bdi dir="ltr">{name(current)}</bdi>
          </span>
        )}
      </div>
    </section>
  );
}
