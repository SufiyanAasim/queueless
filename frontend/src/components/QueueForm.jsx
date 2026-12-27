import { useState } from 'react';
import { Field, Notice } from './ui.jsx';

export const EMPTY_QUEUE_FORM = { label: '', prefix: '', capacity: '', avgServiceSeconds: '', open: '', close: '' };

export function formToPayload(form) {
  return {
    label: form.label.trim(),
    prefix: form.prefix.trim() || undefined,
    capacity: form.capacity === '' ? null : Number(form.capacity),
    avgServiceSeconds: form.avgServiceSeconds === '' ? null : Number(form.avgServiceSeconds),
    workingHours: form.open && form.close ? { open: form.open, close: form.close } : null,
  };
}

/** Create and edit form for one queue. */
export default function QueueForm({ initial, onSubmit, onCancel, busy, submitLabel = 'Save', error }) {
  const [form, setForm] = useState(initial || EMPTY_QUEUE_FORM);
  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }));

  return (
    <form onSubmit={e => { e.preventDefault(); onSubmit(form); }} className="space-y-5">
      <Field label="Queue name" hint="Customers and staff see this name.">
        <input value={form.label} onChange={set('label')} maxLength={50} required placeholder="Eye Specialist" className="field" />
      </Field>
      <div className="grid sm:grid-cols-2 gap-x-4 gap-y-5">
        <Field label="Token letters" hint="1 to 4 letters or digits shown before the number, such as EY-014.">
          <input value={form.prefix} onChange={set('prefix')} maxLength={4} placeholder="EY" className="field uppercase" />
        </Field>
        <Field label="Capacity" hint="Optional. New tokens stop when this many people are waiting. Priority customers are always let in.">
          <input type="number" min="0" value={form.capacity} onChange={set('capacity')} placeholder="No limit" className="field" />
        </Field>
        <Field label="Average service time, in seconds" hint="Used for wait estimates. Leave empty to use the general average.">
          <input type="number" min="1" value={form.avgServiceSeconds} onChange={set('avgServiceSeconds')} placeholder="240" className="field" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Opens"><input type="time" value={form.open} onChange={set('open')} className="field" /></Field>
          <Field label="Closes"><input type="time" value={form.close} onChange={set('close')} className="field" /></Field>
          <p className="field-hint col-span-2">Pakistan time. Customers can only take tokens between these times.</p>
        </div>
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      <div className="flex gap-2">
        <button disabled={busy || !form.label.trim()} className="btn-primary">{busy ? 'Saving…' : submitLabel}</button>
        <button type="button" onClick={onCancel} className="btn-secondary">Cancel</button>
      </div>
    </form>
  );
}
