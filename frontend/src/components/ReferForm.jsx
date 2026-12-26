import { useState } from 'react';
import { Field } from './ui.jsx';

/** Sends the customer being served on to another counter. */
export default function ReferForm({ options, busy, onRefer }) {
  const [to, setTo] = useState('');
  const [reason, setReason] = useState('');
  if (options.length === 0) return null;

  return (
    <form onSubmit={e => { e.preventDefault(); onRefer(to, reason.trim() || null); }} className="grid sm:grid-cols-[1fr_1.3fr_auto] gap-2 items-end">
      <Field label="Send to another counter">
        <select value={to} onChange={e => setTo(e.target.value)} className="field">
          <option value="">Choose a counter</option>
          {options.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}
        </select>
      </Field>
      <Field label="Reason, optional">
        <input value={reason} onChange={e => setReason(e.target.value)} maxLength={300} placeholder="Needs an eye exam" className="field" />
      </Field>
      <button disabled={busy || !to} className="btn-secondary">{busy ? 'Sending…' : 'Refer'}</button>
    </form>
  );
}
