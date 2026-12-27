import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useAppConfig } from '../hooks/useAppConfig.js';
import { useQueues } from '../hooks/useQueues.js';
import { apiAnalytics } from '../services/api.js';
import { apiError, formatMinutes, hourName } from '../utils/tokens.js';
import BarChart from '../components/BarChart.jsx';
import { Loading, Notice, Page, PageHeader, Stat } from '../components/ui.jsx';
import { RELEASE_BADGE } from '../config/release.js';

/** Neighbouring busy hours as ranges: [9, 10, 14] becomes [[9, 11], [14, 15]]. */
function toRanges(hours) {
  const ranges = [];
  [...hours].sort((a, b) => a - b).forEach(h => {
    const last = ranges[ranges.length - 1];
    if (last && last[1] === h) last[1] = h + 1;
    else ranges.push([h, h + 1]);
  });
  return ranges;
}

export default function AdminReport() {
  const { user } = useAuth();
  const signedIn = Boolean(user);
  const cfg = useAppConfig();
  const { services } = useQueues();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!signedIn) return;
    apiAnalytics().then(setData).catch(e => setError(apiError(e, 'The report could not be loaded.')));
  }, [signedIn]);

  if (!user) return <Navigate to="/admin/login" replace />;
  if (error) return <Page><PageHeader title="Traffic report" /><Notice tone="error">{error}</Notice></Page>;
  if (!data) return <Page><PageHeader title="Traffic report" /><Loading>Preparing the report</Loading></Page>;

  const { peakHours = {}, peakHoursByService = {}, totalIssued = 0, totalExpired = 0, dropOffRate = 0, avgWaitSeconds = 0, staffingRecommendation = [] } = data;
  const active = Object.keys(peakHours).map(Number);
  const from = active.length ? Math.min(...active) : 9;
  const to = active.length ? Math.max(...active) : 17;
  const hours = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const busiest = Math.max(...services.flatMap(s => Object.values(peakHoursByService[s.id] || {})), 1);
  const windows = toRanges(staffingRecommendation).map(([a, b]) => `${hourName(a)} to ${hourName(b % 24)}`);
  const made = new Date().toLocaleString(undefined, { dateStyle: 'long', timeStyle: 'short' });

  return (
    <Page className="print:max-w-none">
      <div className="hidden print:flex justify-between items-end border-b-2 border-black pb-3 mb-6 text-black">
        <div><div className="text-xl font-bold">{cfg.orgName}</div>{cfg.location && <div>{cfg.location}</div>}</div>
        <div className="text-right"><div className="font-bold">Traffic report</div><div className="text-sm">{made}</div></div>
      </div>
      <div className="print:hidden">
        <PageHeader title="Traffic report" sub={`Made on ${made}, from every token since the last reset.`}>
          <button onClick={() => window.print()} className="btn-primary">Print or save as PDF</button>
        </PageHeader>
      </div>

      <div className="panel stats grid-cols-2 sm:grid-cols-4 mb-4">
        <div><Stat label="Tokens issued" value={totalIssued} /></div>
        <div><Stat label="Average wait" value={formatMinutes(avgWaitSeconds)} /></div>
        <div><Stat label="No shows" value={totalExpired} /></div>
        <div><Stat label="No show rate" value={`${Math.round(dropOffRate * 100)}%`} /></div>
      </div>

      <section className="panel panel-pad mb-4">
        <h2 className="section-title">What to do</h2>
        {windows.length > 0 ? (
          <p className="mt-1.5">Your busiest time was <strong>{windows.join(' and ')}</strong>. Have your full team at the counters for it, and move breaks and paperwork outside those hours.</p>
        ) : (
          <p className="mt-1.5">{totalIssued ? 'Traffic was steady, with no hour over 10 tokens. No change is needed.' : 'There are no tokens to report on yet.'}</p>
        )}
      </section>

      <section className="panel panel-pad mb-4 print:break-inside-avoid">
        <h2 className="section-title mb-3">Tokens by hour</h2>
        <BarChart label="Tokens by hour" bars={hours.map(h => ({ label: hourName(h), value: peakHours[h] || 0 }))} height={130} />
      </section>

      <section className="panel panel-pad print:break-inside-avoid">
        <h2 className="section-title">Tokens by counter and hour</h2>
        <p className="mb-3 text-sm text-graphite">Stronger colour means busier.</p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm" style={{ borderCollapse: 'separate', borderSpacing: 2 }}>
            <thead><tr><th className="text-left font-medium text-graphite">Counter</th>{hours.map(h => <th key={h} className="p-0 font-medium text-graphite text-xs whitespace-nowrap" aria-label={hourName(h)}><span className="flex justify-center w-0 mx-auto">{h % 3 === 0 ? hourName(h) : ''}</span></th>)}</tr></thead>
            <tbody>
              {services.map(s => (
                <tr key={s.id}>
                  <th scope="row" className="text-left font-semibold pr-3 whitespace-nowrap">{s.title}</th>
                  {hours.map(h => {
                    const n = peakHoursByService[s.id]?.[h] || 0;
                    const strength = n / busiest;
                    return (
                      <td key={h} className={`h-9 min-w-[22px] p-0 text-center rounded-chip text-xs font-semibold ${strength > 0.6 ? 'text-on-accent' : ''}`}
                        style={{ background: n ? `rgb(var(--accent) / ${(0.15 + 0.85 * strength).toFixed(2)})` : 'var(--hover)', printColorAdjust: 'exact', WebkitPrintColorAdjust: 'exact' }}>
                        {n || ''}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <div className="hidden print:block mt-6 text-xs text-black">QueueLess, {RELEASE_BADGE}</div>
    </Page>
  );
}
