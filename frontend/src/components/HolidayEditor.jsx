import { useState } from 'react';
import { dateNow } from '../utils/availability.js';
import { parseLocalDate } from '../utils/tokens.js';
import { Field, Icon } from './ui.jsx';

const dayName = (ymd) => parseLocalDate(ymd).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });

/** The days everything is closed. Past ones are left out when the settings are saved. */
export default function HolidayEditor({ holidays, onChange }) {
  const [date, setDate] = useState('');
  const [name, setName] = useState('');
  const add = () => {
    onChange([...holidays.filter(h => h.date !== date), { date, name: name.trim() || null }].sort((a, b) => a.date.localeCompare(b.date)));
    setDate('');
    setName('');
  };
  return (
    <>
      {holidays.length > 0 && (
        <ul className="rows mb-4">
          {holidays.map(h => (
            <li key={h.date} className="py-2 flex items-center gap-3 text-sm">
              <span className="flex-1 min-w-0 break-words"><span className="font-semibold">{dayName(h.date)}</span>{h.name && `, ${h.name}`}</span>
              <button type="button" onClick={() => onChange(holidays.filter(o => o !== h))} aria-label={`Remove ${dayName(h.date)}`} title="Remove" className="btn-icon"><Icon name="trash" /></button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Date"><input type="date" value={date} min={dateNow()} onChange={e => setDate(e.target.value)} className="field !w-44" /></Field>
        <Field label="Name" className="flex-1 min-w-[160px]"><input value={name} onChange={e => setName(e.target.value)} maxLength={60} placeholder="Eid" className="field" /></Field>
        <button type="button" onClick={add} disabled={!date || date < dateNow()} className="btn-secondary">Add</button>
      </div>
    </>
  );
}
