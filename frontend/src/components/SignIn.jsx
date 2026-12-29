import { useState } from 'react';
import { useAppConfig } from '../hooks/useAppConfig.js';
import { useFlash } from '../utils/flash.js';
import { Field, Notice } from './ui.jsx';

/** Shared sign-in card. `children` holds the links to the other ways in. */
export default function SignIn({ title, sub, onSubmit, loading, error, children }) {
  const cfg = useAppConfig();
  const flash = useFlash();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  return (
    <div className="max-w-md mx-auto py-6 sm:py-14">
      {flash === 'signed-out' && <Notice tone="success" className="mb-3">You are signed out.</Notice>}
      {flash === 'expired' && <Notice className="mb-3">Your session ended. Please sign in again.</Notice>}
      {flash === 'branch-closed' && <Notice className="mb-3">Your branch has closed. Ask an admin to move you to another one.</Notice>}
      <div className="panel p-6 sm:p-8">
        <p className="text-sm text-graphite">{cfg.orgName}</p>
        <h1 className="page-title mt-1">{title}</h1>
        <p className="mt-1.5 text-sm text-graphite">{sub}</p>
        <form onSubmit={e => { e.preventDefault(); onSubmit(username.trim(), password); }} className="mt-6 space-y-5">
          <Field label="Username"><input value={username} onChange={e => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} required className="field" /></Field>
          <Field label="Password"><input type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" required className="field" /></Field>
          {error && <Notice tone="error">{error}</Notice>}
          <button disabled={loading} className="btn-primary btn-lg w-full">{loading ? 'Signing in…' : 'Sign in'}</button>
        </form>
        <div className="mt-6 pt-5 border-t border-rule text-sm text-graphite flex flex-wrap gap-x-5 gap-y-2">{children}</div>
      </div>
    </div>
  );
}
