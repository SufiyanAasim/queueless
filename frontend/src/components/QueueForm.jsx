import { useState } from 'react';
import { DAYS } from '../utils/availability.js';
import { Field, Icon, Notice } from './ui.jsx';

const DAY_NAMES = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };
const WEEK = [...DAYS.slice(1), DAYS[0]];
const MAX_QUESTIONS = 5;
const KINDS = [['text', 'Short answer'], ['choice', 'Pick one'], ['yesno', 'Yes or no']];

export const EMPTY_QUEUE_FORM = { label: '', prefix: '', capacity: '', avgServiceSeconds: '', open: '', close: '', days: {}, openOnHolidays: false, questions: [] };

/** A saved queue as this form edits it. */
export const queueToForm = (queue) => ({
  label: queue.label, prefix: queue.prefix || '', capacity: queue.capacity ?? '', avgServiceSeconds: queue.avgServiceSeconds ?? '',
  open: queue.workingHours?.open || '', close: queue.workingHours?.close || '',
  days: queue.workingHours?.days || {},
  openOnHolidays: Boolean(queue.openOnHolidays),
  questions: (queue.questions || []).map(q => ({ ...q, options: (q.options || []).join(', ') })),
});

export function formToPayload(form) {
  const usual = form.open && form.close ? { open: form.open, close: form.close } : null;
  const days = Object.fromEntries(Object.entries(form.days).filter(([, d]) => d.closed || (d.open && d.close)));
  return {
    label: form.label.trim(),
    prefix: form.prefix.trim() || undefined,
    capacity: form.capacity === '' ? null : Number(form.capacity),
    avgServiceSeconds: form.avgServiceSeconds === '' ? null : Number(form.avgServiceSeconds),
    workingHours: usual || Object.keys(days).length ? { ...usual, days } : null,
    openOnHolidays: form.openOnHolidays,
    questions: form.questions.filter(q => q.label.trim()).map(({ id, label, type, required, options }) => ({
      id, label: label.trim(), type, required: Boolean(required),
      ...(type === 'choice' && { options: options.split(',').map(o => o.trim()).filter(Boolean) }),
    })),
  };
}

/** What still has to be filled in, or null. */
function problemWith(form) {
  if (Boolean(form.open) !== Boolean(form.close)) return 'Fill in both opening and closing time, or neither.';
  const half = WEEK.find(d => form.days[d] && !form.days[d].closed && !(form.days[d].open && form.days[d].close));
  if (half) return `Fill in both times for ${DAY_NAMES[half]}.`;
  const short = form.questions.find(q => q.type === 'choice' && q.label.trim() && new Set(q.options.split(',').map(o => o.trim()).filter(Boolean)).size < 2);
  if (short) return `Give at least two choices for "${short.label.trim()}", separated by commas.`;
  return null;
}

function WeekHours({ days, onChange }) {
  const set = (day, value) => {
    const next = { ...days };
    if (value) next[day] = value; else delete next[day];
    onChange(next);
  };
  return (
    <ul className="mt-3 rows border-t border-rule">
      {WEEK.map(day => {
        const own = days[day];
        const mode = !own ? 'usual' : own.closed ? 'closed' : 'own';
        return (
          <li key={day} className="py-2 flex flex-wrap items-center gap-2">
            <span className="w-24 text-sm font-medium">{DAY_NAMES[day]}</span>
            <select
              value={mode} aria-label={`Hours on ${DAY_NAMES[day]}`} className="field !w-36"
              onChange={e => set(day, { usual: null, closed: { closed: true }, own: { open: '', close: '' } }[e.target.value])}
            >
              <option value="usual">Usual hours</option>
              <option value="closed">Closed</option>
              <option value="own">Other hours</option>
            </select>
            {mode === 'own' && (
              <span className="flex items-center gap-2">
                <input type="time" value={own.open} aria-label={`${DAY_NAMES[day]} opens`} onChange={e => set(day, { ...own, open: e.target.value })} className="field !w-32" />
                <span className="text-sm text-graphite">to</span>
                <input type="time" value={own.close} aria-label={`${DAY_NAMES[day]} closes`} onChange={e => set(day, { ...own, close: e.target.value })} className="field !w-32" />
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function QuestionEditor({ questions, onChange }) {
  const change = (i, patch) => onChange(questions.map((q, at) => (at === i ? { ...q, ...patch } : q)));
  return (
    <div className="space-y-3">
      {questions.map((q, i) => (
        <div key={i} className="tile p-3 space-y-3">
          <div className="flex items-start gap-2">
            <input value={q.label} onChange={e => change(i, { label: e.target.value })} maxLength={120} aria-label={`Question ${i + 1}`} placeholder="Which documents do you have?" className="field" />
            <button type="button" onClick={() => onChange(questions.filter((_, at) => at !== i))} aria-label={`Remove question ${i + 1}`} title="Remove" className="btn-icon"><Icon name="trash" /></button>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <select value={q.type} onChange={e => change(i, { type: e.target.value })} aria-label={`Kind of question ${i + 1}`} className="field !w-40">
              {KINDS.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
            </select>
            <label className="flex items-center gap-2 text-sm font-medium cursor-pointer">
              <input type="checkbox" checked={Boolean(q.required)} onChange={e => change(i, { required: e.target.checked })} className="w-[18px] h-[18px]" />Must be answered
            </label>
          </div>
          {q.type === 'choice' && <input value={q.options || ''} onChange={e => change(i, { options: e.target.value })} aria-label={`Choices for question ${i + 1}`} placeholder="CNIC, Passport, Neither" className="field" />}
        </div>
      ))}
      {questions.length < MAX_QUESTIONS && (
        <button type="button" onClick={() => onChange([...questions, { label: '', type: 'text', required: false, options: '' }])} className="btn-secondary btn-sm">Add a question</button>
      )}
    </div>
  );
}

/** Create and edit form for one queue. */
export default function QueueForm({ initial, onSubmit, onCancel, busy, submitLabel = 'Save', error }) {
  const [form, setForm] = useState(initial || EMPTY_QUEUE_FORM);
  const [problem, setProblem] = useState(null);
  const [byDay, setByDay] = useState(Object.keys(form.days).length > 0);
  const put = (patch) => { setForm(f => ({ ...f, ...patch })); setProblem(null); };
  const set = (k) => (e) => put({ [k]: e.target.value });

  const submit = (e) => {
    e.preventDefault();
    const found = problemWith(form);
    setProblem(found);
    if (!found) onSubmit(form);
  };

  return (
    <form onSubmit={submit} className="space-y-5">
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
      </div>

      <fieldset className="border-t border-rule pt-5">
        <legend className="sr-only">Opening hours</legend>
        <h3 className="font-semibold">Opening hours</h3>
        <p className="field-hint mb-3">Pakistan time. Customers can only take tokens while the queue is open. Leave empty to stay open all day.</p>
        <div className="grid grid-cols-2 gap-3 max-w-sm">
          <Field label="Opens"><input type="time" value={form.open} onChange={set('open')} className="field" /></Field>
          <Field label="Closes"><input type="time" value={form.close} onChange={set('close')} className="field" /></Field>
        </div>
        {byDay ? <WeekHours days={form.days} onChange={days => put({ days })} /> : (
          <button type="button" onClick={() => setByDay(true)} className="btn-secondary btn-sm mt-3">Set different hours for some days</button>
        )}
        <label className="mt-4 flex items-start gap-3 cursor-pointer">
          <input type="checkbox" checked={form.openOnHolidays} onChange={e => put({ openOnHolidays: e.target.checked })} className="w-[18px] h-[18px] mt-0.5 shrink-0" />
          <span>
            <span className="block text-sm font-semibold">Open on holidays too</span>
            <span className="block field-hint">For an emergency counter. Holidays are listed under Settings.</span>
          </span>
        </label>
      </fieldset>

      <fieldset className="border-t border-rule pt-5">
        <legend className="sr-only">Questions</legend>
        <h3 className="font-semibold">Questions for the customer</h3>
        <p className="field-hint mb-3">Asked before the token is given, up to {MAX_QUESTIONS}. Staff see the answers. They are removed when the queue is cleared.</p>
        <QuestionEditor questions={form.questions} onChange={questions => put({ questions })} />
      </fieldset>

      {(problem || error) && <Notice tone="error">{problem || error}</Notice>}
      <div className="flex gap-2">
        <button disabled={busy || !form.label.trim()} className="btn-primary">{busy ? 'Saving…' : submitLabel}</button>
        <button type="button" onClick={onCancel} className="btn-secondary">Cancel</button>
      </div>
    </form>
  );
}
