import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { refreshAppConfig } from '../hooks/useAppConfig.js';
import { apiQueuesOverview, apiSetQueueEnabled, apiReorderQueues } from '../services/api.js';
import { apiError, formatMinutes } from '../utils/tokens.js';
import QueueStatusChips, { queueCode } from '../components/QueueStatusChips.jsx';
import { Empty, Icon, Loading, Notice, Page, PageHeader } from '../components/ui.jsx';

export default function AdminQueues() {
  const { user } = useAuth();
  const signedIn = Boolean(user);
  const [queues, setQueues] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setQueues(await apiQueuesOverview()); }
    catch (e) { setError(apiError(e, 'The queues could not be loaded.')); setQueues(q => q || []); }
  }, []);

  useEffect(() => {
    if (!signedIn) return undefined;
    load();
    const id = setInterval(load, 8000);
    return () => clearInterval(id);
  }, [signedIn, load]);

  if (!user) return <Navigate to="/admin/login" replace />;

  const run = async (fn) => {
    setBusy(true);
    setError(null);
    try { await fn(); refreshAppConfig(true); }
    catch (e) { setError(apiError(e, 'That change could not be saved.')); }
    await load();
    setBusy(false);
  };

  const active = (queues || []).filter(q => !q.archived);
  const archived = (queues || []).filter(q => q.archived);
  const move = (index, by) => {
    const order = [...active];
    [order[index], order[index + by]] = [order[index + by], order[index]];
    setQueues([...order, ...archived]);
    run(() => apiReorderQueues(order.map(q => q.id)));
  };

  const row = (q, i) => (
    <tr key={q.id}>
      <td className="!pl-5">
        <Link to={`/admin/queues/${q.id}`} className="block font-semibold hover:text-accent">{q.label}</Link>
        <span className="text-[13px] text-graphite">Tokens look like {queueCode(q, 14)}</span>
      </td>
      <td><span className="flex gap-1.5"><QueueStatusChips queue={q} /></span></td>
      <td className="font-medium">{queueCode(q, q.nowServing)}</td>
      <td className="text-right font-semibold">{q.waitingCount ?? 0}{q.capacity ? <span className="font-normal text-graphite"> of {q.capacity}</span> : ''}</td>
      <td>{q.waitingCount ? formatMinutes(q.estimatedWaitSeconds) : 'No wait'}</td>
      <td className="!pr-5">
        <span className="flex justify-end items-center gap-1">
          {!q.archived && (
            <>
              <button onClick={() => move(i, -1)} disabled={busy || i === 0} aria-label={`Move ${q.label} up`} className="p-2 rounded-control hover:bg-hover disabled:opacity-30"><Icon name="up" size={16} /></button>
              <button onClick={() => move(i, 1)} disabled={busy || i === active.length - 1} aria-label={`Move ${q.label} down`} className="p-2 rounded-control hover:bg-hover disabled:opacity-30"><Icon name="down" size={16} /></button>
              <button onClick={() => run(() => apiSetQueueEnabled(q.id, !q.enabled))} disabled={busy} className="btn-secondary btn-sm">{q.enabled ? 'Disable' : 'Enable'}</button>
            </>
          )}
          <Link to={`/admin/queues/${q.id}`} className="btn-secondary btn-sm">Manage</Link>
        </span>
      </td>
    </tr>
  );
  const table = (items) => (
    <div className="panel overflow-x-auto">
      <table className="data-table min-w-[780px]">
        <thead><tr><th className="!pl-5">Queue</th><th>Status</th><th>Serving</th><th className="text-right">Waiting</th><th>Expected wait</th><th /></tr></thead>
        <tbody>{items.map(row)}</tbody>
      </table>
    </div>
  );

  return (
    <Page>
      <PageHeader title="Queues" sub="What customers can take a token for, in the order they see it.">
        <Link to="/admin/queues/new" className="btn-primary">New queue</Link>
      </PageHeader>
      {error && <Notice tone="error" className="mb-4">{error}</Notice>}
      {!queues ? <Loading>Loading queues</Loading> : queues.length === 0 ? (
        <Empty title="You are using the default counters" action={<Link to="/admin/queues/new" className="btn-primary">Create a queue</Link>}>
          They come from the organisation type in Settings. The first queue you create here replaces them.
        </Empty>
      ) : (
        <>
          {active.length > 0 && table(active)}
          {archived.length > 0 && <><h2 className="section-title mt-8 mb-3">Archived</h2>{table(archived)}</>}
        </>
      )}
    </Page>
  );
}
