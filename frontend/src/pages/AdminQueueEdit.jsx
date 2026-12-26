import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { refreshAppConfig } from '../hooks/useAppConfig.js';
import { useQueues } from '../hooks/useQueues.js';
import {
  apiGetQueue, apiUpdateQueue, apiSetQueueEnabled, apiArchiveQueue, apiDeleteQueue,
  apiListStaff, apiAssignStaffQueue, apiQueueAnalytics,
} from '../services/api.js';
import { apiError, formatMinutes, hourName } from '../utils/tokens.js';
import BarChart from '../components/BarChart.jsx';
import QueueForm, { formToPayload } from '../components/QueueForm.jsx';
import QueueStatusChips, { queueCode } from '../components/QueueStatusChips.jsx';
import ShareDialog from '../components/ShareDialog.jsx';
import { Chip, Field, Loading, Notice, Page, PageHeader, Stat } from '../components/ui.jsx';

function History({ queueId, label }) {
  const [data, setData] = useState(null);
  const [sharing, setSharing] = useState(false);
  useEffect(() => {
    let active = true;
    apiQueueAnalytics(queueId).then(d => { if (active) setData(d); }).catch(() => {});
    return () => { active = false; };
  }, [queueId]);
  const close = useCallback(() => setSharing(false), []);
  if (!data) return null;

  const bars = Object.entries(data.peakHours || {}).map(([h, value]) => ({ h: Number(h), label: hourName(Number(h)), value })).sort((a, b) => a.h - b.h);
  return (
    <section className="panel panel-pad">
      <div className="flex items-center justify-between gap-3">
        <h2 className="section-title">Activity</h2>
        <button onClick={() => setSharing(true)} className="btn-secondary btn-sm">Share</button>
      </div>
      <p className="mt-1 text-sm text-graphite">{data.totalIssued} token{data.totalIssued === 1 ? '' : 's'} so far{data.avgWaitSeconds != null ? `, average wait ${formatMinutes(data.avgWaitSeconds)}` : ''}.</p>
      {bars.length > 0 && <div className="mt-4"><h3 className="label mb-2">Tokens by hour</h3><BarChart label="Tokens by hour" bars={bars} height={110} /></div>}
      {sharing && (
        <ShareDialog
          onClose={close}
          payload={{ type: 'analytics', title: `${label} snapshot`, data: {
            label, totalIssued: data.totalIssued, waitingCount: data.waitingCount,
            nowServing: data.nowServing, avgWaitSeconds: data.avgWaitSeconds, estimatedWaitSeconds: data.estimatedWaitSeconds,
          } }}
        />
      )}
    </section>
  );
}

function StaffAssignment({ queue }) {
  const { labelOf } = useQueues();
  const [staff, setStaff] = useState([]);
  const [picked, setPicked] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const load = useCallback(() => apiListStaff().then(setStaff).catch(() => setError('The staff list could not be loaded.')), []);
  useEffect(() => { load(); }, [load]);

  const assigned = staff.filter(m => m.service === queue.key);
  const assign = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try { await apiAssignStaffQueue(picked, queue.key); setPicked(''); await load(); }
    catch (err) { setError(apiError(err, 'The staff member could not be assigned.')); }
    finally { setBusy(false); }
  };

  return (
    <section className="panel panel-pad">
      <h2 className="section-title">Staff at this counter</h2>
      {assigned.length === 0 ? <p className="mt-2 text-sm text-graphite">Nobody yet.</p> : (
        <ul className="mt-2 rows">
          {assigned.map(m => (
            <li key={m.username} className="py-2.5 flex items-center justify-between gap-3">
              <span className="font-medium">{m.displayName || m.username}</span>
              <Chip tone={m.online ? 'success' : ''}>{m.online ? 'Online' : 'Offline'}</Chip>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={assign} className="mt-4 flex items-end gap-2">
        <Field label="Move someone here" className="flex-1 min-w-0">
          <select value={picked} onChange={e => setPicked(e.target.value)} className="field">
            <option value="">Choose a person</option>
            {staff.filter(m => m.service !== queue.key).map(m => (
              <option key={m.username} value={m.username}>{m.displayName || m.username}, now at {m.service ? labelOf(m.service) : 'no counter'}</option>
            ))}
          </select>
        </Field>
        <button disabled={busy || !picked} className="btn-secondary">{busy ? 'Moving…' : 'Move'}</button>
      </form>
      {error && <Notice tone="error" className="mt-3">{error}</Notice>}
    </section>
  );
}

export default function AdminQueueEdit() {
  const { user } = useAuth();
  const signedIn = Boolean(user);
  const { id } = useParams();
  const navigate = useNavigate();
  const [queue, setQueue] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(false);

  const load = useCallback(async () => {
    try { setQueue(await apiGetQueue(id)); }
    catch (e) { setError(apiError(e, 'This queue could not be loaded.')); }
    finally { setLoading(false); }
  }, [id]);

  useEffect(() => {
    if (!signedIn) return undefined;
    load();
    const t = setInterval(load, 10_000);
    return () => clearInterval(t);
  }, [signedIn, load]);

  if (!user) return <Navigate to="/admin/login" replace />;
  if (loading) return <Loading>Loading queue</Loading>;
  if (!queue) {
    return (
      <Page width="form" className="!mx-0">
        <PageHeader title="Queue not found" />
        <Notice tone="error">{error}</Notice>
        <Link to="/admin/queues" className="btn-secondary mt-4">All queues</Link>
      </Page>
    );
  }

  const act = async (fn, after = load) => {
    setBusy(true);
    setError(null);
    setSaved(false);
    try { await fn(); refreshAppConfig(true); await after(); }
    catch (e) { setError(apiError(e, 'That change could not be saved.')); }
    finally { setBusy(false); }
  };

  const remove = () => {
    if (window.confirm(`Delete ${queue.label} for good? This cannot be undone.`)) act(() => apiDeleteQueue(id), () => navigate('/admin/queues'));
  };

  return (
    <Page>
      <PageHeader title={queue.label} sub={<span className="flex items-center gap-2"><QueueStatusChips queue={queue} /><Link to="/admin/queues" className="link">All queues</Link></span>}>
        {!queue.archived && <button onClick={() => act(() => apiSetQueueEnabled(id, !queue.enabled))} disabled={busy} className="btn-secondary">{queue.enabled ? 'Disable' : 'Enable'}</button>}
      </PageHeader>
      {error && <Notice tone="error" className="mb-4">{error}</Notice>}
      {saved && <Notice tone="success" className="mb-4">Changes saved.</Notice>}

      <div className="panel stats grid-cols-3 mb-4">
        <div><Stat label="Waiting" value={queue.waitingCount ?? 0} /></div>
        <div><Stat label="Now serving" value={queueCode(queue, queue.nowServing)} accent={queue.nowServing != null} /></div>
        <div><Stat label="Expected wait" value={queue.waitingCount ? formatMinutes(queue.estimatedWaitSeconds) : 'No wait'} /></div>
      </div>

      <div className="grid xl:grid-cols-[1.3fr_1fr] gap-4 items-start">
        <div className="space-y-4 min-w-0">
          {!queue.archived && (
            <section className="panel panel-pad">
              <h2 className="section-title mb-4">Settings</h2>
              <QueueForm
                key={id}
                initial={{
                  label: queue.label, prefix: queue.prefix || '', capacity: queue.capacity ?? '', avgServiceSeconds: queue.avgServiceSeconds ?? '',
                  open: queue.workingHours?.open || '', close: queue.workingHours?.close || '',
                }}
                onSubmit={form => act(() => apiUpdateQueue(id, formToPayload(form)), async () => { setSaved(true); await load(); })}
                onCancel={() => navigate('/admin/queues')} busy={busy} submitLabel="Save changes"
              />
            </section>
          )}
          <History queueId={id} label={queue.label} />
        </div>
        <div className="space-y-4">
          {!queue.archived && <StaffAssignment queue={queue} />}
          <section className="panel panel-pad">
            <h2 className="section-title">{queue.archived ? 'Delete' : 'Archive or delete'}</h2>
            <p className="mt-1.5 text-sm text-graphite">
              {!queue.archived && 'Archiving hides the queue and keeps its history. '}Deleting removes it for good, and is only possible once nobody is waiting or being served.
            </p>
            <div className="mt-4 flex gap-2">
              {!queue.archived && <button onClick={() => act(() => apiArchiveQueue(id))} disabled={busy} className="btn-secondary">Archive</button>}
              <button onClick={remove} disabled={busy} className="btn-danger">Delete</button>
            </div>
          </section>
        </div>
      </div>
    </Page>
  );
}
