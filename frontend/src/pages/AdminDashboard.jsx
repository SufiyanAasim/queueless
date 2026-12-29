import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useAppConfig } from '../hooks/useAppConfig.js';
import { useLiveQueue } from '../hooks/useLiveQueue.js';
import { useQueues } from '../hooks/useQueues.js';
import {
  apiActiveQueue, apiCallNext, apiCallNextPriority, apiPause, apiPauseService, apiReferToken,
  apiReset, apiResume, apiResumeService, apiSetAdminTokenNote, apiSkipToken, apiTokenAction,
} from '../services/api.js';
import {
  apiError, calledFor, clockTime, compareTokens, deskName, formatMinutes, isPriorityTier, latestCalled, tokenCode, waitedFor, waitingFor, withStranded,
} from '../utils/tokens.js';
import { hoursNow, hoursToday, isClosed } from '../utils/availability.js';
import AnnouncementPanel from '../components/AnnouncementPanel.jsx';
import Answers from '../components/Answers.jsx';
import AutoModePanel from '../components/AutoModePanel.jsx';
import LiveTimer, { useNow } from '../components/LiveTimer.jsx';
import ReferForm from '../components/ReferForm.jsx';
import TokenNote from '../components/TokenNote.jsx';
import { Chip, Icon, Notice, Page, PageHeader, Stat, TierChip, TokenStatus } from '../components/ui.jsx';

const TILES = 12;
// Beyond this many counters, the quiet ones fold away.
const COMPACT_AT = 6;
const ROW = 'grid gap-x-3 gap-y-1 items-center grid-cols-[1fr_auto] md:grid-cols-[minmax(150px,1.7fr)_minmax(84px,1fr)_minmax(72px,0.8fr)_64px_minmax(92px,0.8fr)_128px] px-4 sm:px-5';

export default function AdminDashboard() {
  const { user } = useAuth();
  const cfg = useAppConfig();
  const { services: active, labelOf } = useQueues();
  const { state, tokens, announcement, loading, isLive, metrics, refresh } = useLiveQueue(apiActiveQueue, Boolean(user));
  const now = useNow(15_000);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const [query, setQuery] = useState('');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [picked, setPicked] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const [showQuiet, setShowQuiet] = useState(false);

  const waiting = tokens.filter(t => t.status === 'waiting').sort(compareTokens);

  const services = withStranded(active, tokens, cfg.industry);

  // Open the first counter with something going on, then leave the choice alone.
  const firstActive = services.find(s => tokens.some(t => t.service === s.id && ['called', 'waiting'].includes(t.status)))?.id;
  useEffect(() => {
    if (!loading && picked === null && firstActive) setPicked(firstActive);
  }, [loading, picked, firstActive]);

  if (!user) return <Navigate to="/admin/login" replace />;

  const code = (t) => tokenCode(t, cfg.industry);
  const paused = state?.status === 'paused';
  const pausedServices = state?.pausedServices || [];
  const priority = waiting.filter(isPriorityTier);
  const served = metrics?.servedToday ?? 0;
  const serving = latestCalled(tokens);
  const overdue = cfg.slaMinutes ? waiting.filter(t => now - t.issuedAt > cfg.slaMinutes * 60_000).sort((a, b) => a.issuedAt - b.issuedAt) : [];

  const run = async (name, fn, confirm) => {
    if (confirm && !window.confirm(confirm)) return;
    setBusy(name);
    setError(null);
    try { await fn(); await refresh(); }
    catch (e) { setError(apiError(e, 'That did not work. Check your connection and try again.')); }
    finally { setBusy(null); }
  };

  const callCounter = (id, desk) => run(`call:${id}:${desk ?? ''}`, () => apiCallNext(id, user.username, desk));
  const act = (action, t) => run(`${action}:${t.id}`, () => apiTokenAction(action, t.id));
  const noShow = (t) => run(`skip:${t.id}`, () => apiSkipToken(t.id), `Mark ${code(t)} as a no-show?`);

  const q = query.trim().toLowerCase();
  const found = q
    ? tokens.filter(t => [code(t), t.id, t.note, t.patientName].some(v => v?.toLowerCase().includes(q))).sort((a, b) => b.issuedAt - a.issuedAt).slice(0, 10)
    : overdueOnly ? overdue : null;

  const counter = services.find(s => s.id === picked) || services[0];
  const line = counter ? waitingFor(tokens, counter.id, cfg, state) : [];
  const atDesks = counter ? calledFor(tokens, counter.id) : [];
  // The server refuses a regular call while priority customers wait anywhere, unless they take turns.
  const blockedFor = (own) => !cfg.priorityRatio && priority.length > 0 && own[0] && !isPriorityTier(own[0]);
  const counterPaused = counter && pausedServices.includes(counter.id);
  const isQuiet = (s) => s.id !== counter?.id && !pausedServices.includes(s.id)
    && !tokens.some(t => t.service === s.id && ['called', 'waiting'].includes(t.status));
  const quiet = services.length > COMPACT_AT ? services.filter(isQuiet) : [];
  const listed = showQuiet ? services : services.filter(s => !quiet.includes(s));

  return (
    <Page>
      <PageHeader title="Queue control" sub={loading ? 'Connecting' : `${paused ? 'Paused' : 'Running'}, ${active.filter(s => !pausedServices.includes(s.id) && !isClosed(s, cfg)).length} of ${active.length} counters open`}>
        <div className="relative">
          <Icon name="search" size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-graphite" />
          <input type="search" value={query} onChange={e => setQuery(e.target.value)} aria-label="Find a token" placeholder="Find a token or name" className="field !pl-9 w-56" />
        </div>
        <button onClick={() => run('pause', paused ? apiResume : apiPause)} disabled={busy !== null || loading} className={paused ? 'btn-primary' : 'btn-secondary'}>
          {paused ? 'Resume queue' : 'Pause queue'}
        </button>
      </PageHeader>

      <div className="space-y-2 mb-4 empty:hidden">
        {!isLive && <Notice>Live updates are off. This page refreshes every few seconds instead.</Notice>}
        {paused && <Notice>The queue is paused. Customers cannot take tokens until you resume it.</Notice>}
        {error && <Notice tone="error">{error}</Notice>}
      </div>

      {found && (
        <section aria-label="Tokens found" className="panel mb-4 overflow-hidden">
          <div className="px-5 py-3 flex items-center justify-between">
            <h2 className="font-semibold">{q ? `Results for "${query.trim()}"` : `Waiting longer than ${cfg.slaMinutes} minutes`}</h2>
            <button onClick={() => { setQuery(''); setOverdueOnly(false); }} className="btn-text">Close</button>
          </div>
          {found.length === 0 ? <p className="px-5 pb-5 text-sm text-graphite">No tokens to show.</p> : (
            <ul className="rows border-t border-rule max-h-[420px] overflow-y-auto">
              {found.map(t => <FoundToken key={t.id} onReturn={() => act('return', t)} token={t} code={code(t)} service={labelOf(t.service)} now={now} onSaved={refresh} />)}
            </ul>
          )}
        </section>
      )}

      <div className="panel stats grid-cols-2 md:grid-cols-4 mb-4">
        <div><Stat label="Waiting" value={waiting.length} hint={waiting.length ? `Longest ${waitedFor(waiting.reduce((a, b) => (a.issuedAt < b.issuedAt ? a : b)), now)}` : 'Nobody in line'} /></div>
        <div><Stat label="Last called" value={serving ? code(serving) : 'None'} hint={serving && `${labelOf(serving.service)}, ${clockTime(serving.calledAt)}`} accent={Boolean(serving)} /></div>
        <div><Stat label="Served today" value={served} hint={<Link to="/admin/analytics" className="hover:text-ink underline underline-offset-[3px]">See analytics</Link>} /></div>
        <div><Stat label="Priority waiting" value={priority.length} hint={cfg.priorityRatio ? `Taking turns, ${cfg.priorityRatio} then a regular one` : 'Called before everyone else'} /></div>
      </div>

      {overdue.length > 0 && !overdueOnly && (
        <div role="status" className="notice notice-warn mb-4 flex items-center justify-between gap-4">
          <span>{overdue.length} {overdue.length === 1 ? 'person has' : 'people have'} waited longer than your {cfg.slaMinutes} minute target.</span>
          <button onClick={() => setOverdueOnly(true)} className="font-semibold underline underline-offset-[3px] whitespace-nowrap">See who</button>
        </div>
      )}
      {priority.length > 0 && (
        <div className="notice notice-warn mb-4 flex flex-wrap items-center justify-between gap-3">
          <span><span className="font-semibold">Priority first: </span>{priority.slice(0, 4).map(t => `${code(t)} at ${labelOf(t.service)}`).join(', ')}{priority.length > 4 && ` and ${priority.length - 4} more`}</span>
          <button onClick={() => run('priority', () => apiCallNextPriority(user.username))} disabled={busy !== null || paused} className="btn-primary btn-sm">{busy === 'priority' ? 'Calling…' : 'Call next priority'}</button>
        </div>
      )}

      <div className="grid xl:grid-cols-[1fr_290px] gap-4 items-start">
        <div className="space-y-4 min-w-0">
          <section aria-label="Counters" className="panel overflow-hidden">
            <div className={`${ROW} hidden md:grid py-3 text-[13px] font-medium text-graphite`}>
              <span>Counter</span><span>Serving</span><span>Next</span><span className="text-right">Waiting</span><span className="pl-3">Longest wait</span><span />
            </div>
            <ul className="rows md:border-t border-rule">
              {listed.map(s => {
                const own = waitingFor(tokens, s.id, cfg, state);
                const here = calledFor(tokens, s.id);
                const called = here[here.length - 1];
                const several = here.length > 1;
                const closed = pausedServices.includes(s.id);
                const blocked = blockedFor(own);
                const oldest = own.length ? own.reduce((a, b) => (a.issuedAt < b.issuedAt ? a : b)) : null;
                const selected = counter?.id === s.id;
                return (
                  <li key={s.id} className={`${ROW} py-2.5 ${selected ? 'bg-accent-soft' : ''}`}>
                    <button onClick={() => { setPicked(s.id); setShowAll(false); }} aria-pressed={selected} className="text-left min-w-0 min-h-[40px]">
                      <span className="block font-semibold leading-tight">{s.title}</span>
                      <span className="block text-[13px] text-graphite truncate">
                        <span className="md:hidden">{called ? `Serving ${code(called)}, ` : ''}{own.length} waiting</span>
                        <span className="hidden md:inline">{closed ? 'Paused' : isClosed(s, cfg) ? closedText(s, cfg) : s.desc}</span>
                      </span>
                    </button>
                    <span className="hidden md:block">
                      {called ? <><span className="block font-semibold text-accent text-lg leading-tight">{code(called)}</span>{several ? <span className="text-[13px] text-graphite">{here.length} desks</span> : <LiveTimer since={called.calledAt} className="text-[13px] text-graphite" />}</> : <span className="text-graphite text-sm">{closed || isClosed(s, cfg) ? 'None' : 'Free'}</span>}
                    </span>
                    <span className="hidden md:block font-medium">{own[0] ? code(own[0]) : <span className="text-graphite text-sm">None</span>}</span>
                    <span className="hidden md:block text-right font-semibold">{own.length}</span>
                    <span className={`hidden md:block pl-3 text-sm ${oldest && overdue.includes(oldest) ? 'text-warn font-semibold' : ''}`}>{oldest ? waitedFor(oldest, now) : ''}</span>
                    {closed ? (
                      <button onClick={() => run(`pause:${s.id}`, () => apiResumeService(s.id))} disabled={busy !== null} className="btn-secondary btn-sm">Resume</button>
                    ) : several ? (
                      <button onClick={() => { setPicked(s.id); setShowAll(false); }} className="btn-secondary btn-sm">See desks</button>
                    ) : (
                      <button
                        onClick={() => callCounter(s.id)} disabled={busy !== null || paused || blocked || (!own.length && !called)}
                        title={blocked ? 'Priority customers are called first' : undefined} className="btn-secondary btn-sm"
                      >
                        {busy === `call:${s.id}:` ? 'Working…' : blocked ? 'Priority first' : called && !own.length ? 'Finish' : 'Call next'}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
            {quiet.length > 0 && (
              <button onClick={() => setShowQuiet(v => !v)} className="w-full px-5 py-2.5 border-t border-rule text-sm font-semibold text-graphite text-left hover:bg-hover">
                {showQuiet ? 'Hide free counters' : `Show ${quiet.length} free counters`}
              </button>
            )}
          </section>

          {counter && (
            <section aria-label={`${counter.title} details`} className="panel panel-pad">
              <div className="flex items-center justify-between gap-3">
                <h2 className="section-title">{counter.title}</h2>
                <button onClick={() => run(`pause:${counter.id}`, () => (counterPaused ? apiResumeService : apiPauseService)(counter.id))} disabled={busy !== null} className="btn-text underline underline-offset-[3px]">
                  {counterPaused ? 'Resume this counter' : 'Pause this counter'}
                </button>
              </div>

              {atDesks.map(o => (
                <DeskCard
                  key={o.id} token={o} code={code(o)} busy={busy} next={line[0] && code(line[0])} blocked={blockedFor(line)} paused={paused || counterPaused}
                  options={active.filter(s => s.id !== counter.id && !pausedServices.includes(s.id))}
                  onCall={() => callCounter(counter.id, o.desk ?? null)} onAct={(action) => act(action, o)} onNoShow={() => noShow(o)}
                  onRefer={(to, reason) => run('refer', () => apiReferToken(o.id, to, reason))}
                />
              ))}

              {line.length === 0 ? (
                <p className="mt-2 text-sm text-graphite">Nobody is waiting here.</p>
              ) : (
                <>
                  <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                    {(showAll ? line : line.slice(0, TILES)).map(t => (
                      <div key={t.id} className="tile px-3 py-2 min-w-0" title={t.note || undefined}>
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-semibold">{code(t)}</span>
                          <TierChip token={t} />
                        </div>
                        <div className="text-[13px] text-graphite truncate">{t.patientName ? `${t.patientName}, ` : ''}{waitedFor(t, now)}</div>
                      </div>
                    ))}
                  </div>
                  {line.length > TILES && <button onClick={() => setShowAll(v => !v)} className="btn-text mt-3 underline underline-offset-[3px]">{showAll ? 'Show fewer' : `Show all ${line.length}`}</button>}
                </>
              )}
            </section>
          )}
        </div>

        <aside className="grid sm:grid-cols-2 xl:grid-cols-1 gap-4">
          <AutoModePanel services={active} state={state} onChange={refresh} />
          <AnnouncementPanel current={announcement} />
          <section className="panel panel-pad">
            <h2 className="font-semibold">End of day</h2>
            <p className="mt-1.5 text-sm text-graphite">
              Clears every token and starts again from 1.{cfg.autoResetTime && ` Runs on its own at ${cfg.autoResetTime}.`}
            </p>
            <button onClick={() => run('reset', apiReset, 'Reset the queue? This removes every token, including people still waiting, and stops auto mode.')} disabled={busy !== null} className="btn-danger w-full mt-3">Reset queue</button>
          </section>
        </aside>
      </div>
    </Page>
  );
}

/** Why a counter is closed, and when it opens if that is still today. */
function closedText(service, cfg) {
  const today = hoursToday(service, cfg);
  return today?.open > hoursNow() ? `Closed, opens at ${today.open}` : today?.closed ? 'Closed today' : 'Closed for today';
}

/** One customer at a desk, with everything an admin can do about them. */
function DeskCard({ token, code, busy, next, blocked, paused, options, onCall, onAct, onNoShow, onRefer }) {
  const [referring, setReferring] = useState(false);
  const off = busy !== null;
  return (
    <div className="mt-3 pb-4 mb-4 border-b border-rule">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <span className="text-5xl font-semibold tracking-[-0.045em] text-accent">{code}</span>
        <span className="flex-1 min-w-[160px]">
          <span className="flex items-center gap-2 font-semibold">{token.patientName || 'No name given'} <TierChip token={token} /></span>
          <span className="block text-sm text-graphite">
            {token.desk && `${deskName(token.desk)}, `}{token.desk ? 'called' : 'Called'} {clockTime(token.calledAt)}, waited {formatMinutes((token.calledAt - token.issuedAt) / 1000)}{token.groupSize > 1 && `, group of ${token.groupSize}`}
          </span>
          {token.referralReason && <span className="block text-sm text-graphite">Referred: {token.referralReason}</span>}
          <Answers answers={token.answers} className="mt-1" />
        </span>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {next && !paused && <button onClick={onCall} disabled={off || blocked} title={blocked ? 'Priority customers are called first' : undefined} className="btn-secondary btn-sm">Finish and call {next}</button>}
        <button onClick={() => onAct('finish')} disabled={off} className="btn-secondary btn-sm">Finish</button>
        <button onClick={() => onAct('recall')} disabled={off} className="btn-secondary btn-sm">Call again</button>
        {options.length > 0 && <button onClick={() => setReferring(v => !v)} aria-expanded={referring} className="btn-secondary btn-sm">Refer</button>}
        <button onClick={onNoShow} disabled={off} className="btn-danger btn-sm">No show</button>
      </div>
      {referring && <div className="mt-4"><ReferForm busy={busy === 'refer'} options={options} onRefer={onRefer} /></div>}
    </div>
  );
}

function FoundToken({ token, code, service, now, onSaved, onReturn }) {
  const [editing, setEditing] = useState(false);
  return (
    <li className="px-5 py-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="w-20 text-xl font-semibold tracking-[-0.03em]">{code}</span>
        <span className="flex-1 min-w-[160px]">
          <span className="block text-sm font-medium">{token.patientName || 'No name given'}</span>
          <span className="block text-[13px] text-graphite">{service}, issued {clockTime(token.issuedAt)}{token.status === 'waiting' && `, waiting ${waitedFor(token, now)}`}</span>
          {token.note && <span className="block text-[13px] text-graphite">Note: {token.note}</span>}
          <Answers answers={token.answers} className="mt-1" />
        </span>
        <TierChip token={token} />
        <TokenStatus status={token.status} />
        {token.status === 'expired' && token.skippedAt && !token.requeued && <button onClick={onReturn} className="btn-text underline underline-offset-[3px]">Bring back</button>}
        <button onClick={() => setEditing(v => !v)} className="btn-text underline underline-offset-[3px]">{editing ? 'Close' : token.note ? 'Edit note' : 'Add note'}</button>
      </div>
      {editing && <div className="mt-3"><TokenNote token={token} save={apiSetAdminTokenNote} onDone={onSaved} /></div>}
    </li>
  );
}
