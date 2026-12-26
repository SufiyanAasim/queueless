import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { apiGetShare } from '../services/api.js';
import { formatMinutes } from '../utils/tokens.js';
import { Empty, Loading, Page, PageHeader, Stat } from '../components/ui.jsx';

function Snapshot({ share }) {
  const d = share.data || {};
  if (share.type === 'analytics' || share.type === 'queue_snapshot') {
    const wait = d.estimatedWaitSeconds ?? d.avgWaitSeconds;
    const stats = [
      ['Tokens issued', d.totalIssued],
      ['Waiting', d.waitingCount],
      ['Now serving', d.nowServing === undefined ? undefined : d.nowServing ?? 'None'],
      ['Expected wait', wait === undefined ? undefined : wait > 0 ? formatMinutes(wait) : 'No wait'],
    ].filter(([, v]) => v !== undefined);
    return <div className="panel stats grid-cols-2 sm:grid-cols-4">{stats.map(([label, value]) => <div key={label}><Stat label={label} value={value ?? 0} /></div>)}</div>;
  }
  if (share.type === 'token') {
    return (
      <div className="panel p-8 text-center">
        <div className="text-7xl font-semibold tracking-[-0.045em] text-accent">{d.number != null ? String(d.number).padStart(3, '0') : 'None'}</div>
        <p className="mt-2 text-graphite">{[d.service, d.status].filter(Boolean).join(', ')}</p>
      </div>
    );
  }
  return (
    <dl className="panel rows">
      {Object.entries(d).map(([k, v]) => (
        <div key={k} className="px-5 py-3 grid sm:grid-cols-[200px_1fr] gap-x-4"><dt className="font-semibold">{k}</dt><dd className="break-words">{typeof v === 'object' ? JSON.stringify(v) : String(v)}</dd></div>
      ))}
    </dl>
  );
}

export default function ShareView() {
  const { id } = useParams();
  const [share, setShare] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    apiGetShare(id).then(setShare).catch(e => setError(
      e.response?.status === 410 ? 'This link has expired' : e.response ? 'This link does not work' : 'This page could not be loaded'
    ));
  }, [id]);

  if (error) return <Page width="form"><Empty title={error}>Ask the person who shared it for a new one.</Empty></Page>;
  if (!share) return <Loading />;
  return (
    <Page width="reading">
      <PageHeader title={share.title} sub={`As it was on ${new Date(share.createdAt).toLocaleString(undefined, { dateStyle: 'long', timeStyle: 'short' })}`}>
        <button onClick={() => window.print()} className="btn-secondary">Print</button>
      </PageHeader>
      <Snapshot share={share} />
    </Page>
  );
}
