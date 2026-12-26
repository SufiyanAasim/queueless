import { useState } from 'react';
import { apiError } from '../utils/tokens.js';
import { Field } from './ui.jsx';

/** Note on one token. Mount with key={token.id} so it never shows another customer's text. */
export default function TokenNote({ token, save, onDone }) {
  const [text, setText] = useState(token.note || '');
  const [state, setState] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    setState('Saving…');
    try {
      await save(token.id, text.trim());
      setState('Saved');
      onDone?.();
    } catch (err) {
      setState(apiError(err, 'The note could not be saved.'));
    }
  };

  return (
    <form onSubmit={submit}>
      <div className="flex gap-2 items-end">
        <Field label="Note" className="flex-1">
          <input value={text} onChange={e => { setText(e.target.value); setState(null); }} maxLength={120} placeholder="Shown to staff and on the display board" className="field" />
        </Field>
        <button disabled={state === 'Saving…' || text.trim() === (token.note || '')} className="btn-secondary">Save</button>
      </div>
      {state && <p role="status" className="field-hint mt-1.5">{state}</p>}
    </form>
  );
}
