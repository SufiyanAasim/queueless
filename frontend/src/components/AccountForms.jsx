import { useEffect, useState } from 'react';
import { apiError } from '../utils/tokens.js';
import { Field, Notice, Page, PageHeader } from './ui.jsx';

export function ProfilePage({ username, facts, current, load, save, onSaved, hint }) {
  const [name, setName] = useState(current || '');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);

  // The server copy wins, unless the person has already started typing.
  useEffect(() => {
    let active = true;
    load().then(p => { if (active && p.displayName) setName(n => (n === (current || '') ? p.displayName : n)); }).catch(() => {});
    return () => { active = false; };
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const displayName = name.trim();
      await save({ displayName });
      onSaved({ displayName });
      setMessage(['success', 'Your name is updated.']);
    } catch (err) {
      setMessage(['error', apiError(err, 'Your name could not be saved.')]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page width="form" className="!mx-0">
      <PageHeader title="My profile" />
      <div className="panel panel-pad">
        <dl className="grid sm:grid-cols-2 gap-4 pb-5 mb-5 border-b border-rule">
          {[['Username', username], ...facts].map(([k, v]) => (
            <div key={k}><dt className="label">{k}</dt><dd className="font-semibold break-words">{v}</dd></div>
          ))}
        </dl>
        <form onSubmit={submit} className="space-y-5">
          <Field label="Display name" hint={hint}>
            <input value={name} onChange={e => { setName(e.target.value); setMessage(null); }} maxLength={50} required autoComplete="name" className="field" />
          </Field>
          {message && <Notice tone={message[0]}>{message[1]}</Notice>}
          <button disabled={busy || !name.trim()} className="btn-primary">{busy ? 'Saving…' : 'Save'}</button>
        </form>
      </div>
    </Page>
  );
}

const EMPTY = { current: '', next: '', repeat: '' };

export function PasswordPage({ save }) {
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const set = (k) => (e) => { setForm(f => ({ ...f, [k]: e.target.value })); setMessage(null); };

  const submit = async (e) => {
    e.preventDefault();
    if (form.next !== form.repeat) { setMessage(['error', 'The new passwords do not match.']); return; }
    setBusy(true);
    setMessage(null);
    try {
      await save(form.current, form.next);
      setForm(EMPTY);
      setMessage(['success', 'Your password is changed.']);
    } catch (err) {
      setMessage(['error', apiError(err, 'Your password could not be changed.')]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page width="form" className="!mx-0">
      <PageHeader title="Change password" />
      <form onSubmit={submit} className="panel panel-pad space-y-5">
        <Field label="Current password"><input type="password" value={form.current} onChange={set('current')} autoComplete="current-password" required className="field" /></Field>
        <Field label="New password" hint="At least 8 characters"><input type="password" value={form.next} onChange={set('next')} autoComplete="new-password" minLength={8} required className="field" /></Field>
        <Field label="Repeat the new password"><input type="password" value={form.repeat} onChange={set('repeat')} autoComplete="new-password" minLength={8} required className="field" /></Field>
        {message && <Notice tone={message[0]}>{message[1]}</Notice>}
        <button disabled={busy} className="btn-primary">{busy ? 'Saving…' : 'Change password'}</button>
      </form>
    </Page>
  );
}
