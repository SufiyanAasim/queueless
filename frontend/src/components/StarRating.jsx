import { useState } from 'react';
import { useLanguage } from '../context/LanguageContext.jsx';

const LABELS = ['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent'];

export function StarPicker({ value, onChange }) {
  const { t } = useLanguage();
  const [hovered, setHovered] = useState(0);
  const shown = hovered || value;
  return (
    <div className="flex items-center gap-3">
      <div role="radiogroup" aria-label={t('Rating')} className="flex" onMouseLeave={() => setHovered(0)}>
        {[1, 2, 3, 4, 5].map(n => (
          <button
            key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} out of 5, ${t(LABELS[n])}`}
            onClick={() => onChange(n)} onMouseEnter={() => setHovered(n)}
            className={`w-11 h-11 text-[32px] leading-none rounded-control ${n <= shown ? 'text-warn' : 'text-ash opacity-50'}`}
          >★</button>
        ))}
      </div>
      <span className="text-sm font-semibold text-graphite">{t(LABELS[shown])}</span>
    </div>
  );
}

export function Stars({ rating }) {
  return (
    <span role="img" aria-label={`${rating} out of 5`} className="tracking-wide text-warn">
      {'★'.repeat(rating)}<span className="text-ash opacity-50">{'★'.repeat(5 - rating)}</span>
    </span>
  );
}
