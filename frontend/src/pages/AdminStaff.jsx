import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useAppConfig } from '../hooks/useAppConfig.js';
import { useQueues } from '../hooks/useQueues.js';
import { apiListStaff, apiCreateStaff, apiDeleteStaff, apiAssignStaffDesk, apiAssignStaffQueue, apiMoveStaff } from '../services/api.js';
import { branchesFor, currentBranch } from '../utils/branch.js';
import { apiError } from '../utils/tokens.js';
import DeskField from '../components/DeskField.jsx';
import { Chip, Empty, Field, Loading, Notice, Page, PageHeader } from '../components/ui.jsx';

const EMPTY = { username: '', password: '', displayName: '', service: '', pin: '' };

export default function AdminStaff() {
  const { user } = useAuth();
  const { services, labelOf } = useQueues();
  const branches = branchesFor(user, useAppConfig());
  const [members, setMembers] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState(null);
  const [error, setError] = useState(null);
  const [busyUser, setBusyUser] = useState(null);
  const [moved, setMoved] = useState(null);

  useEffect(() => {
    if (!user) return undefined;
    apiListStaff().then(setMembers).catch(e => { setError(apiError(e, 'The staff list could not be loaded.')); setMembers([]); });
    // Only the online status is refreshed, so an edit in progress is not undone.
    const id = setInterval(() => {
      apiListStaff().then(fresh => setMembers(list => list?.map(m => ({ ...m, online: fresh.find(f => f.username === m.username)?.online })))).catch(() => {});
    }, 20_000);
    return () => clearInterval(id);
  }, [user]);

  if (!user) return <Navigate to="/admin/login" replace />;

  const service = services.some(s => s.id === form.service) ? form.service : services[0]?.id;
  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }));

  const create = async (e) => {
    e.preventDefault();
    setCreating(true);
    setFormError(null);
    try {
      const member = await apiCreateStaff({ ...form, service });
      setMembers(m => [...m, member]);
      setForm(EMPTY);
    } catch (err) {
      setFormError(apiError(err, 'The staff member could not be added.'));
    } finally {
      setCreating(false);
    }
  };

  const change = async (username, fn, apply, fallback) => {
    setBusyUser(username);
    setError(null);
    try { await fn(); setMembers(apply); }
    catch (err) { setError(apiError(err, fallback)); }
    finally { setBusyUser(null); }
  };
  const move = (m, to) => change(m.username, () => apiAssignStaffQueue(m.username, to), list => list.map(x => (x.username === m.username ? { ...x, service: to } : x)), 'The counter could not be changed.');
  const moveBranch = (m, branch) => {
    const { name } = branches.find(b => b.id === branch);
    const who = m.displayName || m.username;
    if (!window.confirm(`Move ${who} to ${name}? They stop working here right away.`)) return;
    setMoved(null);
    change(m.username, async () => { await apiMoveStaff(m.username, branch); setMoved(`${who} now works at ${name}. Check the counter and desk there.`); }, list => list.filter(x => x.username !== m.username), 'They could not be moved.');
  };
  const remove = (m) => {
    if (!window.confirm(`Remove ${m.displayName || m.username}? They will no longer be able to sign in.`)) return;
    change(m.username, () => apiDeleteStaff(m.username), list => list.filter(x => x.username !== m.username), 'The staff member could not be removed.');
  };

  const online = (members || []).filter(m => m.online).length;

  return (
    <Page>
      <PageHeader title="Staff" sub={members ? `${members.length} ${members.length === 1 ? 'person' : 'people'}, ${online} online now` : 'Loading'} />
      {error && <Notice tone="error" className="mb-4">{error}</Notice>}
      {moved && <Notice tone="success" className="mb-4">{moved}</Notice>}
      <div className="grid xl:grid-cols-[1fr_340px] gap-4 items-start">
        {!members ? <Loading>Loading staff</Loading> : members.length === 0 ? (
          <Empty title="No staff yet">Add the first person who works at a counter.</Empty>
        ) : (
          <div className="panel overflow-x-auto">
            <table className="data-table min-w-[700px]">
              <thead><tr><th className="!pl-5">Name</th><th>Counter</th><th>Desk</th><th>Status</th><th>Kiosk PIN</th>{branches.length > 1 && <th>Branch</th>}<th /></tr></thead>
              <tbody>
                {members.map(m => (
                  <tr key={m.username}>
                    <td className="!pl-5"><span className="block font-semibold">{m.displayName || m.username}</span><span className="text-[13px] text-graphite">{m.username}</span></td>
                    <td>
                      <select value={m.service || ''} onChange={e => move(m, e.target.value)} disabled={busyUser === m.username} aria-label={`Counter for ${m.displayName || m.username}`} className="field !min-h-[36px] !py-1 !text-sm">
                        {!services.some(s => s.id === m.service) && <option value={m.service || ''}>{m.service ? labelOf(m.service) : 'None'}</option>}
                        {services.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}
                      </select>
                    </td>
                    <td>
                      <DeskField
                        value={m.desk} label={`Desk for ${m.displayName || m.username}`} onError={setError} className="!w-24 !min-h-[36px] !py-1 !text-sm"
                        save={async (desk) => { await apiAssignStaffDesk(m.username, desk); setMembers(list => list.map(x => (x.username === m.username ? { ...x, desk } : x))); }}
                      />
                    </td>
                    <td>{m.online ? <Chip tone="success">Online</Chip> : <Chip>Offline</Chip>}</td>
                    <td className="text-graphite">{m.hasPin ? 'Set' : 'Not set'}</td>
                    {branches.length > 1 && (
                      <td>
                        <select value={currentBranch()} onChange={e => moveBranch(m, e.target.value)} disabled={busyUser === m.username} aria-label={`Branch for ${m.displayName || m.username}`} className="field !min-h-[36px] !py-1 !text-sm">
                          {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                        </select>
                      </td>
                    )}
                    <td className="text-right !pr-5"><button onClick={() => remove(m)} disabled={busyUser === m.username} className="btn-text !text-accent">Remove</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <form onSubmit={create} className="panel panel-pad space-y-4">
          <h2 className="section-title">Add a staff member</h2>
          <Field label="Name"><input value={form.displayName} onChange={set('displayName')} maxLength={50} placeholder="Ali Raza" className="field" /></Field>
          <Field label="Username"><input value={form.username} onChange={set('username')} required autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="ali.raza" className="field" /></Field>
          <Field label="Password" hint="At least 8 characters"><input type="password" value={form.password} onChange={set('password')} required minLength={8} autoComplete="new-password" className="field" /></Field>
          <Field label="Counter">
            <select value={service} onChange={set('service')} className="field">{services.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}</select>
          </Field>
          <Field label="Kiosk PIN" hint="Optional, 4 to 6 digits for signing in on a shared screen">
            <input inputMode="numeric" pattern="\d{4,6}" maxLength={6} value={form.pin} onChange={e => setForm(f => ({ ...f, pin: e.target.value.replace(/\D/g, '') }))} autoComplete="off" className="field" />
          </Field>
          {formError && <Notice tone="error">{formError}</Notice>}
          <button disabled={creating} className="btn-primary w-full">{creating ? 'Adding…' : 'Add staff member'}</button>
        </form>
      </div>
    </Page>
  );
}
