import { useCallback, useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useQueues } from '../hooks/useQueues.js';
import { apiAnalytics, apiExportEvents, apiStaffMetrics } from '../services/api.js';
import { apiError, formatDuration, formatMinutes, hourName, parseLocalDate } from '../utils/tokens.js';
import BarChart from '../components/BarChart.jsx';
import PredictiveInsights from '../components/PredictiveInsights.jsx';
import { Loading, Notice, Page, PageHeader, Stat } from '../components/ui.jsx';

function StaffTable() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    apiStaffMetrics().then(r => setRows(r || [])).catch(e => setError(apiError(e, 'Staff figures could not be loaded.')));
  }, []);

  return (
    <section className="panel panel-pad">
      <h2 className="section-title">Staff</h2>
      {error ? <Notice tone="error" className="mt-3">{error}</Notice> : !rows ? <Loading /> : rows.length === 0 ? (
        <p className="mt-2 text-sm text-graphite">Figures appear once staff have called and finished visits.</p>
      ) : (
        <div className="mt-2 overflow-x-auto">
          <table className="data-table">
            <thead><tr><th className="!pl-0">Name</th><th className="text-right">Served</th><th className="text-right !pr-0">Average visit</th></tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.username || i}>
                  <td className="!pl-0 font-semibold">{r.displayName || r.username || 'Unknown'}</td>
                  <td className="text-right">{r.tokensServed ?? 0}</td>
                  <td className="text-right !pr-0">{r.avgServiceSeconds > 0 ? formatDuration(r.avgServiceSeconds) : 'No data'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default function AdminAnalytics() {
  const { user } = useAuth();
  const signedIn = Boolean(user);
  const { services, labelOf } = useQueues();
  const [data, setData] = useState(null);
  const [updated, setUpdated] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null);
  const [hoursOf, setHoursOf] = useState('all');

  // Figures already on screen stay there when a refresh fails.
  const load = useCallback(() => apiAnalytics()
    .then(d => { setData(d); setUpdated(new Date()); setError(null); })
    .catch(e => setError(apiError(e, 'The figures could not be loaded.'))), []);

  useEffect(() => {
    if (!signedIn) return undefined;
    load();
    const id = setInterval(load, 30_000);
    return () => clearInterval(id);
  }, [signedIn, load]);

  if (!user) return <Navigate to="/admin/login" replace />;

  const refresh = async () => { setBusy('refresh'); await load(); setBusy(null); };
  const exportCsv = async () => {
    setBusy('export');
    try {
      const url = URL.createObjectURL(await apiExportEvents());
      const a = document.createElement('a');
      a.href = url;
      a.download = 'queue_events.csv';
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e.response?.status === 404 ? 'There are no events to export yet.' : 'The export failed. Please try again.');
    } finally {
      setBusy(null);
    }
  };

  const header = (
    <>
      <PageHeader title="Analytics" sub={updated ? `Updated ${updated.toLocaleTimeString()}` : 'Loading'}>
        <button onClick={refresh} disabled={busy !== null} className="btn-secondary">{busy === 'refresh' ? 'Refreshing…' : 'Refresh'}</button>
        <button onClick={exportCsv} disabled={busy !== null} className="btn-secondary">{busy === 'export' ? 'Exporting…' : 'Export CSV'}</button>
      </PageHeader>
      {error && <Notice tone="error" className="mb-4">{error}</Notice>}
    </>
  );
  if (!data) return <Page>{header}{!error && <Loading>Loading figures</Loading>}</Page>;

  const {
    peakHours = {}, peakHoursByService = {}, totalIssued = 0, totalExpired = 0, totalReferred = 0,
    dropOffRate = 0, avgWaitSeconds = 0, staffingRecommendation = [], serviceDistribution = {}, dailyTrend = {},
  } = data;

  const days = Object.entries(dailyTrend).map(([date, value]) => {
    const d = parseLocalDate(date);
    return { label: d.toLocaleDateString(undefined, { weekday: 'short' }), title: d.toLocaleDateString(undefined, { dateStyle: 'medium' }), value };
  });

  // Only counters that exist today: tokens from an earlier setup would add stale rows.
  const share = services.map(s => ({ ...s, count: serviceDistribution[s.id] || 0 })).filter(s => s.count > 0).sort((a, b) => b.count - a.count);
  const shareTotal = share.reduce((n, s) => n + s.count, 0);

  const source = hoursOf === 'all' ? peakHours : peakHoursByService[hoursOf] || {};
  const active = Object.keys(peakHours).map(Number);
  const from = active.length ? Math.min(...active) : 8;
  const to = active.length ? Math.max(...active) : 17;
  const hourBars = Array.from({ length: to - from + 1 }, (_, i) => ({ label: hourName(from + i), value: source[from + i] || 0 }));

  return (
    <Page>
      {header}
      <div className="panel stats grid-cols-2 lg:grid-cols-5 mb-4">
        <div><Stat label="Tokens issued" value={totalIssued} /></div>
        <div><Stat label="Average wait" value={formatMinutes(avgWaitSeconds)} /></div>
        <div><Stat label="No shows" value={totalExpired} /></div>
        <div><Stat label="No show rate" value={`${(dropOffRate * 100).toFixed(1)}%`} accent={dropOffRate > 0.2} /></div>
        <div><Stat label="Referred" value={totalReferred} /></div>
      </div>

      <div className="grid xl:grid-cols-2 gap-4 items-start">
        <section className="panel panel-pad min-w-0">
          <h2 className="section-title mb-3">Tokens in the last 7 days</h2>
          <BarChart label="Tokens per day" bars={days} />
        </section>
        <section className="panel panel-pad min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h2 className="section-title">Tokens by hour</h2>
            <select value={hoursOf} onChange={e => setHoursOf(e.target.value)} aria-label="Counter" className="field !w-auto !min-h-[34px] !py-1 !text-sm">
              <option value="all">All counters</option>
              {services.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}
            </select>
          </div>
          <BarChart label="Tokens by hour" bars={hourBars} />
        </section>

        <section className="panel panel-pad">
          <h2 className="section-title">Busiest counters</h2>
          {share.length === 0 ? <p className="mt-2 text-sm text-graphite">No tokens for your current counters yet.</p> : (
            <ul className="mt-3 space-y-3">
              {share.map(s => (
                <li key={s.id}>
                  <div className="flex justify-between text-sm"><span className="font-semibold">{labelOf(s.id)}</span><span className="text-graphite">{s.count}, {Math.round((s.count / shareTotal) * 100)}%</span></div>
                  <div className="mt-1 h-2 rounded-[3px] bg-hover overflow-hidden"><div className="h-full bg-accent" style={{ width: `${(s.count / share[0].count) * 100}%` }} /></div>
                </li>
              ))}
            </ul>
          )}
        </section>
        <div className="space-y-4">
          <section className="panel panel-pad">
            <h2 className="section-title">Staffing</h2>
            {staffingRecommendation.length > 0 ? (
              <>
                <p className="mt-1.5 text-sm text-graphite">On a normal day these hours bring more than 10 tokens. Plan for extra counters:</p>
                <p className="mt-1 font-semibold">{staffingRecommendation.map(h => `${hourName(h)} to ${hourName((h + 1) % 24)}`).join(', ')}</p>
              </>
            ) : <p className="mt-1.5 text-sm text-graphite">No hour brings more than 10 tokens on a normal day, so there is nothing to change.</p>}
          </section>
          <StaffTable />
        </div>
      </div>
      <div className="mt-4"><PredictiveInsights /></div>
    </Page>
  );
}
