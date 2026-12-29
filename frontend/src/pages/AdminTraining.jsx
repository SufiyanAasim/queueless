import { useCallback, useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useQueues } from '../hooks/useQueues.js';
import { apiTraining } from '../services/api.js';
import { apiError, formatDuration } from '../utils/tokens.js';
import { Chip, Loading, Notice, Page, PageHeader } from '../components/ui.jsx';

// Every state the server can report: what it is called, its colour, and what to do.
const CLUSTER = {
  ok: ['Connected', 'success'],
  down: ['No answer', 'accent', 'The database did not answer. Check the cluster in Atlas.'],
  off: ['Not set up', 'warn', 'The backend has no MONGO_URI, so visits are not kept for training.'],
};
const VISITS = {
  ready: ['Ready to train', 'success'],
  collecting: ['Still collecting', 'warn'],
  down: ['Unknown', 'accent', 'The visits could not be counted.'],
  off: ['No data', 'warn', 'Visits are counted once the database is set up.'],
};
const RUN = {
  proposed: ['Better model found', 'success', 'It was proposed as a pull request.'],
  kept: ['Live model stays', 'success', 'There was too little new data, or no real improvement.'],
  dry_run: ['Better model found', 'success', 'This was a dry run, so nothing was proposed.'],
  running: ['Running now', 'warn', 'The result appears here in a few minutes.'],
  failed: ['Failed', 'accent', 'Open the run on GitHub to see why.'],
  no_secret: ['Not set up', 'warn', 'Add the TRAINING_KEY secret and the BACKEND_URL variable to the repository on GitHub.'],
  never: ['Not run yet', 'warn', 'Start the first run on GitHub, or wait for the next one.'],
  missing: ['Not set up', 'warn', 'The repository has no retraining workflow yet.'],
  down: ['No answer', 'warn', 'GitHub did not answer. This page asks again in a few minutes.'],
  off: ['Hidden', '', 'No repository is set on the server.'],
};
const STAGE = { fetch: 'Fetch visits', compare: 'Train and compare', test: 'Test the backend', propose: 'Propose the model' };
const STAGE_STATE = {
  done: ['Done', 'success'], failed: ['Failed', 'accent'], running: ['Running', 'warn'], waiting: ['Waiting', ''], skipped: ['Not needed', ''],
};
const RESULT = { finished: ['Finished', 'success'], failed: ['Failed', 'accent'], running: ['Running', 'warn'] };

const when = (ts) => new Date(ts).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const count = (n) => n.toLocaleString();
const size = (bytes) => (bytes < 1e6 ? `${(bytes / 1000).toFixed(1)} kB` : `${(bytes / 1e6).toFixed(1)} MB`);

function Status({ label, state: [text, tone, note], children }) {
  return (
    <div>
      <div className="label">{label}</div>
      <Chip tone={tone} className="mt-2">{text}</Chip>
      <div className="mt-2 text-[13px] text-graphite">{children || note}</div>
    </div>
  );
}

function Progress({ label, value, goal }) {
  return (
    <li>
      <div className="flex justify-between gap-3 text-sm">
        <span className="font-semibold">{label}</span>
        <span className="text-graphite">{count(value)}, needs {goal}</span>
      </div>
      <div
        className="mt-1 h-2 rounded-[3px] bg-hover overflow-hidden" role="progressbar" aria-label={label}
        aria-valuemin={0} aria-valuemax={goal} aria-valuenow={Math.min(value, goal)}
      >
        <div className={`h-full ${value >= goal ? 'bg-success' : 'bg-accent'}`} style={{ width: `${Math.min(100, (value / goal) * 100)}%` }} />
      </div>
    </li>
  );
}

function Facts({ rows }) {
  return (
    <dl className="mt-3 text-sm">
      {rows.map(([name, value]) => (
        <div key={name} className="flex justify-between gap-4 py-2 border-t border-rule first:border-t-0">
          <dt className="text-graphite">{name}</dt>
          <dd className="font-semibold text-right">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Section({ title, sub, children }) {
  return (
    <section className="panel panel-pad min-w-0">
      <h2 className="section-title">{title}</h2>
      {sub && <p className="mt-1 text-[13px] text-graphite">{sub}</p>}
      {children}
    </section>
  );
}

const Plain = ({ children }) => <p className="mt-2 text-sm text-graphite">{children}</p>;

export default function AdminTraining() {
  const { user } = useAuth();
  const signedIn = Boolean(user);
  const { labelOf } = useQueues();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  // What is on screen stays there when a refresh fails.
  const load = useCallback(() => apiTraining()
    .then(d => { setData(d); setError(null); })
    .catch(e => setError(apiError(e, 'The training status could not be loaded.'))), []);

  useEffect(() => {
    if (!signedIn) return undefined;
    load();
    const id = setInterval(load, 60_000);
    return () => clearInterval(id);
  }, [signedIn, load]);

  if (!user) return <Navigate to="/admin/login" replace />;

  const refresh = async () => { setBusy(true); await load(); setBusy(false); };
  const header = (
    <>
      <PageHeader title="Model training" sub="The forecast can learn from your real visits every week. A new model is used only when it is better and you accept it.">
        <button onClick={refresh} disabled={busy} className="btn-secondary">{busy ? 'Refreshing…' : 'Refresh'}</button>
        {data?.pipeline.url && <a href={data.pipeline.url} target="_blank" rel="noreferrer" className="btn-secondary">Open on GitHub</a>}
      </PageHeader>
      {error && <Notice tone="error" className="mb-4">{error}</Notice>}
    </>
  );
  if (!data) return <Page>{header}{!error && <Loading>Checking the training status</Loading>}</Page>;

  const { cluster, visits, pipeline, model } = data;
  const counted = Boolean(visits.needs);
  const simulated = model?.source === 'simulated';
  const modelState = !model ? ['None', 'warn', 'Forecasts use live figures only.'] : simulated ? ['Sample data', 'warn'] : ['Your visits', 'success'];

  return (
    <Page>
      {header}
      {pipeline.waiting && (
        <Notice tone="success" className="mb-4">
          A better model has been waiting for your decision since {when(pipeline.waiting.openedAt)}.{' '}
          <a href={pipeline.waiting.url} target="_blank" rel="noreferrer" className="link">See its scores on GitHub</a>
        </Notice>
      )}

      <section aria-label="Status" className="panel stats grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 mb-4">
        <Status label="Database cluster" state={CLUSTER[cluster.state]}>
          {cluster.state === 'ok' && `Answered in ${cluster.pingMs} ms.`}
        </Status>
        <Status label="Visits to learn from" state={VISITS[visits.state]}>
          {counted && `${count(visits.visits)} finished in the last ${visits.windowDays} days.`}
        </Status>
        <Status label="Last training run" state={RUN[pipeline.state]} />
        <Status label="Model in use" state={modelState}>
          {model && `Trained on ${count(model.visits)} ${simulated ? 'simulated ' : ''}visits, ${when(model.trainedAt)}.`}
        </Status>
      </section>

      <div className="grid xl:grid-cols-2 gap-4 items-start">
        <div className="grid gap-4 min-w-0">
          <Section title="Enough data to train?">
            {!counted ? <Plain>{VISITS[visits.state][2]}</Plain> : (
              <>
                <ul className="mt-3 space-y-3">
                  <Progress label="Finished visits" value={visits.visits} goal={visits.needs.visits} />
                  <Progress label="Days with visits" value={visits.days} goal={visits.needs.days} />
                  <Progress label="Visits the model has not seen" value={visits.newVisits} goal={visits.needs.newVisits} />
                </ul>
                <p className="mt-3 text-[13px] text-graphite">
                  Visits that auto mode closes do not count, because a timer sets their length.
                  {visits.autoVisits > 0 && ` Left out so far: ${count(visits.autoVisits)}.`}
                </p>
              </>
            )}
          </Section>

          <Section title="Training runs" sub={['missing', 'off'].includes(pipeline.state) ? null : `Next run: ${when(pipeline.nextRunAt)}`}>
            {!pipeline.runs?.length ? <Plain>{RUN[pipeline.state][2]}</Plain> : (
              <>
                <h3 className="mt-4 label">Steps of the last run</h3>
                <ol className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {pipeline.stages.map(s => (
                    <li key={s.id} className="tile px-3 py-2.5">
                      <div className="text-sm font-semibold">{STAGE[s.id]}</div>
                      <Chip tone={STAGE_STATE[s.state][1]} className="mt-2">{STAGE_STATE[s.state][0]}</Chip>
                    </li>
                  ))}
                </ol>
                <div className="mt-4 overflow-x-auto">
                  <table className="data-table">
                    <thead><tr><th className="!pl-0">Started</th><th>By</th><th className="!pr-0">Result</th></tr></thead>
                    <tbody>
                      {pipeline.runs.map(r => (
                        <tr key={r.id}>
                          <td className="!pl-0"><a href={r.url} target="_blank" rel="noreferrer" className="link">{when(r.startedAt)}</a></td>
                          <td>{r.byHand ? 'Hand' : 'Schedule'}</td>
                          <td className="!pr-0"><Chip tone={RESULT[r.result][1]}>{RESULT[r.result][0]}</Chip></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Section>
        </div>

        <div className="grid gap-4 min-w-0">
          <Section title="Database cluster">
            {cluster.state !== 'ok' ? <Plain>{CLUSTER[cluster.state][2]}</Plain> : (
              <Facts rows={[
                ['Database', cluster.database],
                ...cluster.collections.map(c => [c.name, `${count(c.documents)} documents`]),
                ['Data', size(cluster.dataBytes)],
                ['Storage used', size(cluster.storageBytes)],
                ['MongoDB version', cluster.version],
                ...(visits.lastVisitAt ? [['Last finished visit', when(visits.lastVisitAt)]] : []),
              ]} />
            )}
          </Section>

          <Section
            title="What the model learned"
            sub={simulated ? 'These counters come from sample data. Yours appear after the first retraining.' : null}
          >
            {!model?.counters.length ? <Plain>There is no trained model on this server.</Plain> : (
              <div className="mt-2 overflow-x-auto">
                <table className="data-table">
                  <thead><tr><th className="!pl-0">Counter</th><th className="text-right">Typical visit</th><th className="text-right !pr-0">Visits</th></tr></thead>
                  <tbody>
                    {model.counters.map(c => (
                      <tr key={c.key}>
                        <td className="!pl-0 font-semibold">{labelOf(c.key)}</td>
                        <td className="text-right">{formatDuration(c.seconds)}</td>
                        <td className="text-right !pr-0">{count(c.visits)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Section>
        </div>
      </div>
    </Page>
  );
}
