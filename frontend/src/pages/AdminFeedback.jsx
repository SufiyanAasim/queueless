import { useCallback, useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useQueues } from '../hooks/useQueues.js';
import { apiFeedback, apiSubmitFeedback } from '../services/api.js';
import { apiError, servicePrefix } from '../utils/tokens.js';
import { StarPicker, Stars } from '../components/StarRating.jsx';
import { Empty, Field, Loading, Notice, Page, PageHeader, Stat } from '../components/ui.jsx';

function RecordForm({ onSaved }) {
  const [form, setForm] = useState({ token: '', rating: 0, comment: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    // A pasted ticket link works as well as the bare ID.
    const id = form.token.match(/[0-9a-f-]{36}/i)?.[0] || form.token.trim();
    try { await apiSubmitFeedback(id, form.rating, form.comment.trim() || null); onSaved(); }
    catch (err) { setError(apiError(err, 'The feedback could not be saved.')); setBusy(false); }
  };

  return (
    <form onSubmit={submit} className="panel panel-pad mb-4 space-y-4">
      <h2 className="section-title">Record feedback given in person</h2>
      <Field label="Token link or ID" hint="Copy it from the customer's ticket page. The visit must be finished.">
        <input value={form.token} onChange={e => setForm(f => ({ ...f, token: e.target.value }))} required placeholder="3f2b8c1e-9d4a-4c57-8e21-0b6a7f5d1c93" className="field" />
      </Field>
      <div><span className="field-label">Rating</span><StarPicker value={form.rating} onChange={rating => setForm(f => ({ ...f, rating }))} /></div>
      <Field label="Comment" hint="Optional"><textarea value={form.comment} onChange={e => setForm(f => ({ ...f, comment: e.target.value }))} rows={2} maxLength={500} className="field" /></Field>
      {error && <Notice tone="error">{error}</Notice>}
      <button disabled={busy || !form.rating} className="btn-primary">{busy ? 'Saving…' : 'Save feedback'}</button>
    </form>
  );
}

export default function AdminFeedback() {
  const { user } = useAuth();
  const signedIn = Boolean(user);
  const { labelOf, industry } = useQueues();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [recording, setRecording] = useState(false);

  const load = useCallback(() => apiFeedback()
    .then(d => { setData(d); setError(null); })
    .catch(e => { setError(apiError(e, 'The feedback could not be loaded.')); setData(d => d || {}); }), []);
  useEffect(() => { if (signedIn) load(); }, [signedIn, load]);

  if (!user) return <Navigate to="/admin/login" replace />;

  const { entries = [], avgRating, total = 0 } = data || {};
  const services = {};
  entries.forEach(e => { (services[e.service] ||= []).push(e.rating); });
  const rows = Object.entries(services).map(([id, r]) => ({ id, count: r.length, avg: r.reduce((a, b) => a + b, 0) / r.length })).sort((a, b) => a.avg - b.avg);

  return (
    <Page>
      <PageHeader title="Feedback" sub="What customers said after their visit.">
        <button onClick={() => setRecording(v => !v)} className="btn-secondary">{recording ? 'Close' : 'Record feedback'}</button>
      </PageHeader>
      {recording && <RecordForm onSaved={() => { setRecording(false); load(); }} />}
      {error && <Notice tone="error" className="mb-4">{error}</Notice>}
      {!data ? <Loading>Loading feedback</Loading> : entries.length === 0 ? (
        !error && <Empty title="No feedback yet">Customers are asked for a rating once their visit is finished.</Empty>
      ) : (
        <div className="grid xl:grid-cols-[300px_1fr] gap-4 items-start">
          <div className="space-y-4">
            <div className="panel stats grid-cols-2">
              <div><Stat label="Average" value={avgRating} hint="out of 5" /></div>
              <div><Stat label="Responses" value={total} /></div>
            </div>
            <section className="panel panel-pad">
              <h2 className="font-semibold">By service</h2>
              <p className="text-[13px] text-graphite">Lowest rated first</p>
              <ul className="mt-2 rows">
                {rows.map(r => <li key={r.id} className="py-2 flex justify-between gap-3 text-sm"><span>{labelOf(r.id)}</span><span className="whitespace-nowrap"><span className="font-semibold">{r.avg.toFixed(1)}</span> <span className="text-graphite">from {r.count}</span></span></li>)}
              </ul>
            </section>
          </div>
          <ul className="panel rows">
            {entries.map(e => (
              <li key={e.tokenId} className="px-5 py-4">
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                  <span className="flex items-center gap-3"><Stars rating={e.rating} /><span className="text-sm font-semibold">{labelOf(e.service)}</span></span>
                  <span className="text-[13px] text-graphite">{servicePrefix(e.service, industry)}-{String(e.tokenNumber).padStart(3, '0')}, {new Date(e.submittedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</span>
                </div>
                {e.comment && <p className="mt-2 break-words">{e.comment}</p>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Page>
  );
}
