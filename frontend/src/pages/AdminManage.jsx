import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { apiListAdmins, apiCreateAdmin, apiDeleteAdmin, apiSetAdminRole } from '../services/api.js';
import { ROLE_NAME } from '../utils/roles.js';
import { apiError } from '../utils/tokens.js';
import { Chip, Field, Loading, Notice, Page, PageHeader } from '../components/ui.jsx';

const EMPTY = { username: '', password: '', displayName: '', role: 'admin' };

export default function AdminManage() {
  const { user } = useAuth();
  const [admins, setAdmins] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState(null);
  const [error, setError] = useState(null);
  const [busyUser, setBusyUser] = useState(null);

  useEffect(() => {
    if (!user) return;
    apiListAdmins().then(setAdmins).catch(e => { setError(apiError(e, 'The admin list could not be loaded.')); setAdmins([]); });
  }, [user]);

  if (!user) return <Navigate to="/admin/login" replace />;

  // The server enforces both rules; the page only hides what would be refused.
  const canManage = user.role !== 'manager';
  const isSuper = user.role === 'superadmin';
  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }));

  const create = async (e) => {
    e.preventDefault();
    setCreating(true);
    setFormError(null);
    try {
      const admin = await apiCreateAdmin(form);
      setAdmins(a => [...a, admin]);
      setForm(EMPTY);
    } catch (err) {
      setFormError(apiError(err, 'The account could not be added.'));
    } finally {
      setCreating(false);
    }
  };

  const change = async (username, fn, apply, fallback) => {
    setBusyUser(username);
    setError(null);
    try { await fn(); setAdmins(apply); }
    catch (err) { setError(apiError(err, fallback)); }
    finally { setBusyUser(null); }
  };
  const setRole = (a, role) => change(a.username, () => apiSetAdminRole(a.username, role), list => list.map(x => (x.username === a.username ? { ...x, role } : x)), 'The role could not be changed.');
  const remove = (a) => {
    if (!window.confirm(`Remove the admin account ${a.username}? This cannot be undone.`)) return;
    change(a.username, () => apiDeleteAdmin(a.username), list => list.filter(x => x.username !== a.username), 'The account could not be removed.');
  };

  return (
    <Page>
      <PageHeader title="Admins" sub={canManage ? 'People who can manage this workspace.' : 'Managers can see this list. An administrator can add or remove accounts.'} />
      {error && <Notice tone="error" className="mb-4">{error}</Notice>}
      <div className={`grid gap-4 items-start ${canManage ? 'xl:grid-cols-[1fr_340px]' : ''}`}>
        {!admins ? <Loading>Loading admins</Loading> : (
          <div className="panel overflow-x-auto">
            <table className="data-table min-w-[480px]">
              <thead><tr><th className="!pl-5">Name</th><th>Role</th><th /></tr></thead>
              <tbody>
                {admins.map(a => {
                  const self = a.username === user.username;
                  return (
                    <tr key={a.username}>
                      <td className="!pl-5"><span className="flex items-center gap-2 font-semibold">{a.displayName || a.username}{self && <Chip tone="success">You</Chip>}</span><span className="text-[13px] text-graphite">{a.username}</span></td>
                      <td>
                        {isSuper && !self ? (
                          <select value={a.role || 'admin'} onChange={e => setRole(a, e.target.value)} disabled={busyUser === a.username} aria-label={`Role for ${a.username}`} className="field !min-h-[36px] !py-1 !text-sm !w-auto">
                            {Object.entries(ROLE_NAME).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                          </select>
                        ) : (ROLE_NAME[a.role] || ROLE_NAME.admin)}
                      </td>
                      <td className="text-right !pr-5">{canManage && !self && <button onClick={() => remove(a)} disabled={busyUser === a.username} className="btn-text !text-accent">Remove</button>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {canManage && (
          <form onSubmit={create} className="panel panel-pad space-y-4">
            <h2 className="section-title">Add an admin</h2>
            <Field label="Name"><input value={form.displayName} onChange={set('displayName')} maxLength={50} placeholder="Branch manager" className="field" /></Field>
            <Field label="Username"><input value={form.username} onChange={set('username')} required autoComplete="off" autoCapitalize="none" spellCheck={false} className="field" /></Field>
            <Field label="Password" hint="At least 8 characters"><input type="password" value={form.password} onChange={set('password')} required minLength={8} autoComplete="new-password" className="field" /></Field>
            <Field label="Role" hint={form.role === 'manager' ? 'Runs the queue but cannot add or remove admins.' : 'Runs the queue and manages accounts.'}>
              <select value={form.role} onChange={set('role')} className="field"><option value="admin">{ROLE_NAME.admin}</option><option value="manager">{ROLE_NAME.manager}</option></select>
            </Field>
            {formError && <Notice tone="error">{formError}</Notice>}
            <button disabled={creating} className="btn-primary w-full">{creating ? 'Adding…' : 'Add admin'}</button>
          </form>
        )}
      </div>
    </Page>
  );
}
