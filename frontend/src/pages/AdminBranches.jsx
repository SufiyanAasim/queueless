import { useCallback, useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { refreshAppConfig } from '../hooks/useAppConfig.js';
import { apiArchiveBranch, apiCreateBranch, apiListBranches, apiRenameBranch } from '../services/api.js';
import { currentBranch, MAIN, switchBranch } from '../utils/branch.js';
import { apiError, formatMinutes } from '../utils/tokens.js';
import { Chip, Field, Loading, Notice, Page, PageHeader } from '../components/ui.jsx';

const EMPTY = { name: '', location: '', copyFrom: MAIN };
const REFRESH_MS = 30_000;

export default function AdminBranches() {
  const { user } = useAuth();
  const [branches, setBranches] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const [formError, setFormError] = useState(null);

  const load = useCallback(() => apiListBranches().then(setBranches), []);
  const signedIn = Boolean(user);
  useEffect(() => {
    if (!signedIn) return undefined;
    load().catch(e => { setError(apiError(e, 'The branches could not be loaded.')); setBranches([]); });
    const id = setInterval(() => load().catch(() => {}), REFRESH_MS);
    return () => clearInterval(id);
  }, [signedIn, load]);

  if (!user) return <Navigate to="/admin/login" replace />;

  // The server enforces this; the page only hides what would be refused.
  const canManage = user.role !== 'manager' && !user.branches;
  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }));

  const run = async (name, fn, onError, fallback) => {
    setBusy(name);
    onError(null);
    try { await fn(); await load(); refreshAppConfig(true); return true; }
    catch (e) { onError(apiError(e, fallback)); return false; }
    finally { setBusy(null); }
  };
  const create = async (e) => {
    e.preventDefault();
    const done = await run('new', () => apiCreateBranch({ ...form, copyFrom: form.copyFrom || undefined }), setFormError, 'The branch could not be opened.');
    if (done) setForm(EMPTY);
  };
  const rename = (b) => {
    const name = window.prompt('New name for this branch', b.name)?.trim();
    if (name && name !== b.name) run(b.id, () => apiRenameBranch(b.id, name), setError, 'The branch could not be renamed.');
  };
  const close = (b) => {
    if (!window.confirm(`Close ${b.name}? Customers can no longer choose it and its staff cannot work there. Its data is kept, and you can open it again.`)) return;
    run(b.id, () => apiArchiveBranch(b.id, true), setError, 'The branch could not be closed.');
  };
  const reopen = (b) => run(b.id, () => apiArchiveBranch(b.id, false), setError, 'The branch could not be opened.');

  const open = (branches || []).filter(b => !b.archived);
  const total = (key) => open.reduce((sum, b) => sum + b.today[key], 0);

  return (
    <Page>
      <PageHeader
        title="Branches"
        sub={!branches ? 'Loading' : open.length > 1 ? `Today in ${open.length} branches: ${total('issued')} tokens, ${total('served')} served, ${total('waiting')} waiting.` : 'Each branch has its own queues, settings, staff and reports.'}
      />
      {error && <Notice tone="error" className="mb-4">{error}</Notice>}
      <div className={`grid gap-4 items-start ${canManage ? 'xl:grid-cols-[1fr_340px]' : ''}`}>
        {!branches ? <Loading>Loading branches</Loading> : (
          <div className="panel overflow-x-auto">
            <table className="data-table min-w-[760px]">
              <thead><tr><th className="!pl-5">Branch</th><th>Waiting</th><th>Tokens</th><th>Served</th><th>Missed</th><th>Average wait</th><th>Rating</th><th>Staff</th><th /></tr></thead>
              <tbody>
                {branches.map(b => (
                  <tr key={b.id} className={b.archived ? 'text-graphite' : ''}>
                    <td className="!pl-5">
                      <span className="flex flex-wrap items-center gap-2 font-semibold">
                        {b.name}
                        {b.id === currentBranch() && <Chip tone="success">You are here</Chip>}
                        {b.archived ? <Chip>Closed</Chip> : b.paused && <Chip tone="warn">Paused</Chip>}
                      </span>
                      {b.location && b.location !== b.name && <span className="text-[13px] text-graphite">{b.location}</span>}
                    </td>
                    <td>{b.today.waiting}</td>
                    <td>{b.today.issued}</td>
                    <td>{b.today.served}</td>
                    <td>{b.today.missed}</td>
                    <td className="whitespace-nowrap">{b.today.averageWaitSeconds === null ? 'None yet' : formatMinutes(b.today.averageWaitSeconds)}</td>
                    <td className="whitespace-nowrap">{b.today.rating ? `${b.today.rating.average} of 5` : 'None yet'}</td>
                    <td>{b.staff}</td>
                    <td className="!pr-5 text-right whitespace-nowrap space-x-3">
                      {!b.archived && b.id !== currentBranch() && <button onClick={() => switchBranch(b.id, '/admin')} className="btn-text">Go there</button>}
                      {canManage && <button onClick={() => rename(b)} disabled={busy === b.id} className="btn-text">Rename</button>}
                      {canManage && b.id !== MAIN && (b.archived
                        ? <button onClick={() => reopen(b)} disabled={busy === b.id} className="btn-text">Open again</button>
                        : <button onClick={() => close(b)} disabled={busy === b.id} className="btn-text !text-accent">Close</button>)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {canManage && (
          <form onSubmit={create} className="panel panel-pad space-y-4">
            <h2 className="section-title">Add a branch</h2>
            <Field label="Name" hint="Customers choose it by this name."><input value={form.name} onChange={set('name')} required minLength={2} maxLength={50} placeholder="Karachi, Clifton" className="field" /></Field>
            <Field label="Address or city" hint="Optional. Shown on its pages and printed tokens."><input value={form.location} onChange={set('location')} maxLength={100} className="field" /></Field>
            <Field label="Start with" hint="Copies the counters, their hours and questions, and the rules for the line. Staff and tokens are not copied.">
              <select value={form.copyFrom} onChange={set('copyFrom')} className="field">
                {(branches || []).map(b => <option key={b.id} value={b.id}>The counters of {b.name}</option>)}
                <option value="">The built-in counters</option>
              </select>
            </Field>
            {formError && <Notice tone="error">{formError}</Notice>}
            <button disabled={busy === 'new'} className="btn-primary w-full">{busy === 'new' ? 'Adding…' : 'Add branch'}</button>
          </form>
        )}
      </div>
    </Page>
  );
}
