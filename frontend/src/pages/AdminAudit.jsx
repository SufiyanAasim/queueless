import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useAppConfig } from '../hooks/useAppConfig.js';
import { MAIN } from '../utils/branch.js';
import { apiAuditLog } from '../services/api.js';
import { apiError } from '../utils/tokens.js';
import { Empty, Loading, Notice, Page, PageHeader } from '../components/ui.jsx';

const ACTION = {
  'admin.created': 'Added an admin',
  'admin.deleted': 'Removed an admin',
  'admin.role_changed': 'Changed an admin role',
  'admin.branches_changed': 'Changed the branches of an admin',
  'branch.created': 'Added a branch',
  'branch.renamed': 'Renamed a branch',
  'branch.closed': 'Closed a branch',
  'branch.reopened': 'Opened a branch again',
  'staff.moved': 'Moved someone to another branch',
  'staff.deleted': 'Removed a staff member',
  'queue.deleted': 'Deleted a queue',
  'share.created': 'Created a share link',
  'share.revoked': 'Revoked a share link',
  'file.uploaded': 'Uploaded a file',
  'file.deleted': 'Deleted a file',
};

export default function AdminAudit() {
  const { user } = useAuth();
  const signedIn = Boolean(user);
  const branches = useAppConfig().branches || [];
  const nameOf = (id) => branches.find(b => b.id === id)?.name || 'A closed branch';
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!signedIn) return;
    apiAuditLog().then(setItems).catch(e => { setError(apiError(e, 'The audit log could not be loaded.')); setItems([]); });
  }, [signedIn]);

  if (!user) return <Navigate to="/admin/login" replace />;

  return (
    <Page>
      <PageHeader title="Audit log" sub="Admin accounts, branches, staff who moved or left, removed queues, share links and files." />
      {error && <Notice tone="error" className="mb-4">{error}</Notice>}
      {!items ? <Loading>Loading the log</Loading> : items.length === 0 ? (!error && <Empty title="Nothing recorded yet" />) : (
        <div className="panel overflow-x-auto">
          <table className="data-table min-w-[560px]">
            <thead><tr><th className="!pl-5">When</th><th>Who</th><th>What</th>{branches.length > 1 && <th>Branch</th>}<th className="!pr-5">Item</th></tr></thead>
            <tbody>
              {items.map(e => (
                <tr key={e.id}>
                  <td className="!pl-5 whitespace-nowrap text-graphite">{new Date(e.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</td>
                  <td className="font-semibold">{e.actor}</td>
                  <td>{ACTION[e.action] || e.action}</td>
                  {branches.length > 1 && <td>{nameOf(e.branch || MAIN)}</td>}
                  <td className="!pr-5 break-all">{e.target}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Page>
  );
}
