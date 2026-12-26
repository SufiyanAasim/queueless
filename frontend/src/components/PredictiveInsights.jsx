import { useState, useEffect, useCallback } from 'react';
import { apiPredictions } from '../services/api.js';
import { formatMinutes } from '../utils/tokens.js';
import { Chip, Loading, Notice } from './ui.jsx';

const ACTION_LABEL = {
  open_counter: 'Open another counter',
  add_staff: 'Add staff',
  rebalance: 'Rebalance load',
};

/**
 * Predictive insights panel — surfaces the backend's explainable predictions:
 * per-queue wait forecasts, short-horizon congestion alerts, and actionable
 * recommendations. Every item is traceable and labelled with its confidence,
 * with a clear cold-start notice when history is thin.
 */
export default function PredictiveInsights() {
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);

  const load = useCallback(async () => {
    try { setData(await apiPredictions()); setErr(null); }
    catch (e) { setErr(e.response?.data?.error || 'Predictions unavailable.'); }
  }, []);

  useEffect(() => {
    load();
    const id = setInterval(load, 15000);
    return () => clearInterval(id);
  }, [load]);

  if (!data) return err ? null : <div className="panel panel-pad"><Loading>Working out the forecast</Loading></div>;

  return (
    <section className="panel panel-pad">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h2 className="section-title">Forecast</h2>
        <Chip tone={data.coldStart ? 'warn' : 'success'}>
          {data.coldStart ? 'Rule based, little history yet' : `Learned from ${data.sampleSize} events`}
        </Chip>
      </div>
      <p className="mt-1 text-[13px] text-graphite">{data.note}</p>

      <div className="mt-4 space-y-2">
        {data.congestion.map((c, i) => (
          <Notice key={i} tone="error">
            <span className="font-semibold">{c.message}</span>
            <span className="block text-[13px]">{c.recommendation} ({c.confidence} confidence)</span>
          </Notice>
        ))}
        {data.recommendations.map((r, i) => (
          <div key={i} className="tile px-4 py-2.5 text-sm">
            <span className="font-semibold">{ACTION_LABEL[r.action] || r.action}.</span> <span className="text-graphite">{r.reason}</span>
          </div>
        ))}
        {data.congestion.length + data.recommendations.length === 0 && (
          <p className="text-sm text-graphite">Queues are balanced. Nothing to change right now.</p>
        )}
      </div>

      {data.queues.length > 0 && (
        <div className="mt-4 overflow-x-auto">
          <table className="data-table min-w-[420px]">
            <thead><tr><th>Queue</th><th className="text-right">Waiting</th><th className="text-right">Expected wait</th><th>Confidence</th></tr></thead>
            <tbody>
              {data.queues.map(q => (
                <tr key={q.key} title={`Based on: ${q.basis}`}>
                  <td className="font-semibold">{q.label}</td>
                  <td className="text-right">{q.waitingCount}</td>
                  <td className="text-right">{q.predictedWaitSeconds > 0 ? formatMinutes(q.predictedWaitSeconds) : 'No wait'}</td>
                  <td className="capitalize text-graphite">{q.confidence}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
