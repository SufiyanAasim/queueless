import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useStaff } from '../context/StaffContext.jsx';
import { useLiveQueue } from '../hooks/useLiveQueue.js';
import { usePresence } from '../hooks/usePresence.js';
import { useQueues } from '../hooks/useQueues.js';
import { apiStaffQueue, apiStaffProfile, apiStaffCallNext, apiStaffSkipToken, apiSetStaffTokenNote, apiStaffReferToken } from '../services/api.js';
import { apiError, formatMinutes, isPriorityTier, tokenCode, waitedFor, waitingFor } from '../utils/tokens.js';
import LiveTimer, { useNow } from '../components/LiveTimer.jsx';
import ReferForm from '../components/ReferForm.jsx';
import TokenNote from '../components/TokenNote.jsx';
import { Chip, Notice, Page, PageHeader, TierChip } from '../components/ui.jsx';

export default function StaffDashboard() {
  const { staff, updateStaff } = useStaff();
  const { services, labelOf, industry } = useQueues();
  const { state, tokens, announcement, loading, isLive, refresh } = useLiveQueue(apiStaffQueue, Boolean(staff));
  const now = useNow(15_000);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);

  usePresence(staff?.username, staff?.service);

  // The counter may have been reassigned since this person signed in.
  const signedIn = Boolean(staff);
  useEffect(() => {
    if (!signedIn) return;
    apiStaffProfile()
      .then(p => updateStaff({ service: p.service, displayName: p.displayName }))
      .catch(e => { if (e.response?.status === 404) setError('This account is no longer active. Ask an admin for access.'); });
  }, [signedIn, updateStaff]);

  if (!staff) return <Navigate to="/staff/login" replace />;

  const service = staff.service;
  const called = tokens.find(t => t.status === 'called' && t.service === service) || null;
  const waiting = waitingFor(tokens, service);
  const next = waiting[0] || null;
  const elsewhere = tokens.filter(t => t.status === 'waiting' && isPriorityTier(t) && t.service !== service).length;
  const paused = state?.status === 'paused';
  const counterPaused = Boolean(state?.pausedServices?.includes(service));
  const code = (t) => tokenCode(t, industry);

  const run = async (name, fn, fallback) => {
    setBusy(name);
    setError(null);
    try { await fn(); await refresh(); }
    catch (e) { setError(apiError(e, fallback)); }
    finally { setBusy(null); }
  };

  const callNext = () => run('call', apiStaffCallNext, 'The next customer could not be called.');
  const noShow = () => {
    if (window.confirm(`Mark ${code(called)} as a no-show?`)) run('skip', () => apiStaffSkipToken(called.id), 'The token could not be updated.');
  };

  const action = called ? (next ? `Finish and call ${code(next)}` : 'Finish this visit') : (next ? `Call ${code(next)}` : 'No one is waiting');

  return (
    <Page>
      <PageHeader title={labelOf(service)} sub={`${waiting.length} waiting, signed in as ${staff.displayName || staff.username}`}>
        {!loading && <Chip tone={paused || counterPaused ? 'warn' : 'success'}>{paused ? 'Queue paused' : counterPaused ? 'Counter paused' : 'Open'}</Chip>}
      </PageHeader>

      <div className="space-y-2 mb-4 empty:hidden">
        {announcement?.message && <Notice><span className="font-semibold">Notice: </span>{announcement.message}</Notice>}
        {!isLive && <Notice>Live updates are off. This page refreshes every few seconds instead.</Notice>}
        {paused && <Notice>An admin paused the queue. You can call customers once it opens again.</Notice>}
        {!paused && counterPaused && <Notice>An admin paused this counter.</Notice>}
        {elsewhere > 0 && <Notice>{elsewhere} priority {elsewhere === 1 ? 'customer is' : 'customers are'} waiting at other counters and will be called before regular tokens.</Notice>}
        {error && <Notice tone="error">{error}</Notice>}
      </div>

      <div className="grid lg:grid-cols-[1.5fr_1fr] gap-4 items-start">
        <section aria-label="Now serving" className="panel p-5 sm:p-6">
          <div className="flex justify-between gap-3 text-sm">
            <h2 className="font-semibold">Now serving</h2>
            {called && <span className="text-graphite">At counter <LiveTimer since={called.calledAt} /></span>}
          </div>
          {called ? (
            <>
              <div className="mt-3 flex flex-wrap items-center gap-x-8 gap-y-3">
                <div className="text-[84px] sm:text-[108px] leading-none font-semibold tracking-[-0.05em] text-accent">{code(called)}</div>
                <div className="min-w-0">
                  <div className="text-xl font-semibold break-words">{called.patientName || 'No name given'}</div>
                  <div className="text-graphite">
                    Waited {formatMinutes((called.calledAt - called.issuedAt) / 1000)}{called.groupSize > 1 && `, group of ${called.groupSize}`}
                  </div>
                  <div className="mt-2"><TierChip token={called} /></div>
                </div>
              </div>
              {called.referralReason && <p className="mt-4 tile px-4 py-2.5 text-sm"><span className="font-semibold">Why they were referred: </span>{called.referralReason}</p>}
              <div className="mt-5 pt-5 border-t border-rule space-y-4">
                <TokenNote key={called.id} token={called} save={apiSetStaffTokenNote} onDone={refresh} />
                <ReferForm
                  key={`refer-${called.id}`} busy={busy === 'refer'}
                  options={services.filter(s => s.id !== service && !state?.pausedServices?.includes(s.id))}
                  onRefer={(to, reason) => run('refer', () => apiStaffReferToken(called.id, to, reason), 'The customer could not be referred.')}
                />
              </div>
            </>
          ) : (
            <p className="py-14 text-center text-graphite">{next ? 'Ready when you are.' : 'Nobody is at your counter.'}</p>
          )}
          <div className="mt-5 flex flex-wrap gap-2">
            <button onClick={callNext} disabled={busy !== null || paused || counterPaused || (!next && !called)} className="btn-primary btn-lg flex-1 min-w-[220px]">
              {busy === 'call' ? 'Working…' : action}
            </button>
            {called && <button onClick={noShow} disabled={busy !== null} className="btn-secondary btn-lg">{busy === 'skip' ? 'Saving…' : 'No show'}</button>}
          </div>
        </section>

        <section aria-label="Up next" className="panel overflow-hidden">
          <h2 className="px-5 pt-4 pb-3 font-semibold">Up next</h2>
          {waiting.length === 0 ? (
            <p className="px-5 pb-6 text-sm text-graphite">The line is empty.</p>
          ) : (
            <ol className="rows border-t border-rule max-h-[560px] overflow-y-auto">
              {waiting.map(t => (
                <li key={t.id} className="px-5 py-3 flex items-center gap-4">
                  <span className="w-20 text-xl font-semibold tracking-[-0.03em]">{code(t)}</span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-medium truncate">{t.patientName || 'No name given'}</span>
                    {t.note && <span className="block text-[13px] text-graphite truncate">{t.note}</span>}
                  </span>
                  <TierChip token={t} />
                  <span className="text-[13px] text-graphite whitespace-nowrap">{waitedFor(t, now)}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </Page>
  );
}
