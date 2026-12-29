import { useLanguage } from '../context/LanguageContext.jsx';
import { Field } from './ui.jsx';

/** True when every question that must be answered has an answer. */
export const allAnswered = (questions, answers) => (questions || []).every(q => !q.required || answers[q.id]?.trim());

/** Only the answers that belong to these questions. Undefined when there are none. */
export function answersFor(questions, answers) {
  const given = (questions || []).filter(q => answers[q.id]?.trim()).map(q => [q.id, answers[q.id].trim()]);
  return given.length ? Object.fromEntries(given) : undefined;
}

/** The questions a counter asks before it gives out a token. */
export default function QuestionFields({ questions, answers, onChange, large = false }) {
  const { t } = useLanguage();
  return (questions || []).map(q => {
    const label = <><bdi>{t(q.label)}</bdi>{!q.required && <span className="font-normal text-graphite"> ({t('Optional')})</span>}</>;
    if (q.type === 'text') {
      return (
        <Field key={q.id} label={label}>
          <input value={answers[q.id] || ''} onChange={e => onChange(q.id, e.target.value)} required={q.required} maxLength={200} className={`field ${large ? 'min-h-[56px] text-lg' : ''}`} />
        </Field>
      );
    }
    const options = q.type === 'yesno' ? ['Yes', 'No'] : q.options || [];
    return (
      <div key={q.id} role="radiogroup" aria-label={t(q.label)} aria-required={q.required}>
        <span className="field-label">{label}</span>
        <div className="flex flex-wrap gap-2">
          {options.map(o => (
            <button
              key={o} type="button" role="radio" aria-checked={answers[q.id] === o}
              // A second tap takes an optional answer back.
              onClick={() => onChange(q.id, answers[q.id] === o && !q.required ? '' : o)}
              className={`choice font-semibold ${large ? 'min-h-[56px] px-6 text-lg' : 'min-h-[42px] px-4 text-sm'}`}
            >
              <bdi>{t(o)}</bdi>
            </button>
          ))}
        </div>
      </div>
    );
  });
}
