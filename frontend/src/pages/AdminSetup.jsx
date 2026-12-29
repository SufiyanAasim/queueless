import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { publishAppConfig, useAppConfig } from '../hooks/useAppConfig.js';
import { useQueues } from '../hooks/useQueues.js';
import { apiAdminConfig, apiSendSummary, apiUpdateConfig } from '../services/api.js';
import { INDUSTRY_PROFILES } from '../utils/industry.js';
import { apiError } from '../utils/tokens.js';
import HolidayEditor from '../components/HolidayEditor.jsx';
import KioskPanel from '../components/KioskPanel.jsx';
import { Field, Notice, Page, PageHeader } from '../components/ui.jsx';

const CITIES = [
  'Karachi', 'Lahore', 'Islamabad', 'Rawalpindi', 'Faisalabad', 'Multan', 'Peshawar',
  'Quetta', 'Hyderabad', 'Gujranwala', 'Sialkot', 'Bahawalpur', 'Sargodha', 'Sukkur',
  'Abbottabad', 'Mardan', 'Gujrat', 'Larkana', 'Sheikhupura',
];

const toForm = (cfg, summary) => ({
  summaryEmails: summary?.summaryEmails?.join(', ') || '',
  summaryTime: summary?.summaryTime || '',
  industry: cfg.industry || 'general',
  orgName: cfg.orgName && cfg.orgName !== 'QueueLess' ? cfg.orgName : '',
  location: cfg.location || '',
  displayMessage: cfg.displayMessage || '',
  slaMinutes: cfg.slaMinutes ? String(cfg.slaMinutes) : '',
  autoResetTime: cfg.autoResetTime || '',
  priorityRatio: cfg.priorityRatio ? String(cfg.priorityRatio) : '',
  lastTokens: Boolean(cfg.lastTokens),
  holidays: cfg.holidays || [],
});

export default function AdminSetup() {
  const { user } = useAuth();
  const cfg = useAppConfig();
  const { hasCustom } = useQueues();
  const [edits, setEdits] = useState({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  // The summary addresses are not part of the public settings, so they load apart.
  const [summary, setSummary] = useState(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(null);

  useEffect(() => { if (user) apiAdminConfig().then(setSummary).catch(() => setSummary(false)); }, [Boolean(user)]);

  if (!user) return <Navigate to="/admin/login" replace />;

  // Saved settings with this person's unsaved edits on top.
  const form = { ...toForm(cfg, summary), ...edits };
  const set = (k) => (e) => { setEdits(f => ({ ...f, [k]: e.target.value })); setMessage(null); };

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    const next = {
      industry: form.industry,
      orgName: form.orgName.trim(),
      location: form.location.trim() || null,
      displayMessage: form.displayMessage.trim() || null,
      slaMinutes: form.slaMinutes ? Number(form.slaMinutes) : null,
      autoResetTime: form.autoResetTime || null,
      priorityRatio: form.priorityRatio ? Number(form.priorityRatio) : null,
      lastTokens: form.lastTokens,
      holidays: form.holidays,
    };
    try {
      const saved = await apiUpdateConfig({
        ...next,
        // Left alone unless this page has read them.
        ...(summary && { summaryEmails: form.summaryEmails.split(/[\s,;]+/).filter(Boolean), summaryTime: form.summaryTime || null }),
      });
      if (summary) setSummary({ ...summary, summaryEmails: saved.summaryEmails, summaryTime: saved.summaryTime });
      setSent(null);
      publishAppConfig({ ...cfg, ...next, holidays: saved.holidays });
      setEdits({});
      setMessage(['success', 'Settings saved.']);
    } catch (err) {
      setMessage(['error', apiError(err, 'The settings could not be saved. Please try again.')]);
    } finally {
      setSaving(false);
    }
  };

  const sendNow = async () => {
    setSending(true);
    try {
      setSent(['success', (await apiSendSummary()).message]);
    } catch (err) {
      setSent(['error', apiError(err, 'The summary could not be sent. Check the SMTP settings on the server.')]);
    } finally {
      setSending(false);
    }
  };

  return (
    <Page>
      <PageHeader title="Settings" sub="How your organisation appears to customers, and how the queue behaves." />
      <form onSubmit={save} className="grid xl:grid-cols-2 gap-4 items-start">
        <div className="space-y-4">
        <section className="panel panel-pad">
          <h2 className="section-title mb-4">Organisation</h2>
          <div className="grid sm:grid-cols-2 gap-x-4 gap-y-5">
            <Field label="Name" hint="Shown on every page, the display board and printed tokens.">
              <input value={form.orgName} onChange={set('orgName')} required maxLength={100} placeholder="Shifa Hospital" className="field" />
            </Field>
            <Field label="City or branch" hint="Pick a city or type your own.">
              <input value={form.location} onChange={set('location')} list="cities" maxLength={100} placeholder="Karachi" className="field" />
              <datalist id="cities">{CITIES.map(c => <option key={c} value={c} />)}</datalist>
            </Field>
          </div>
        </section>

        <section className="panel panel-pad">
          <h2 className="section-title mb-4">Display board and daily routine</h2>
          <div className="space-y-5">
            <Field label="Welcome message" hint="Optional. Shown on the display board when no other notice is up.">
              <textarea value={form.displayMessage} onChange={set('displayMessage')} rows={2} maxLength={300} placeholder="Welcome to Shifa Hospital. Please take a seat." className="field" />
            </Field>
            <div className="grid sm:grid-cols-2 gap-x-4 gap-y-5">
              <Field label="Longest wait you accept, in minutes" hint="The dashboard warns you when someone waits longer.">
                <input type="number" min="1" max="999" value={form.slaMinutes} onChange={set('slaMinutes')} placeholder="20" className="field" />
              </Field>
              <Field label="Reset the queue every day at" hint="Pakistan time. Clears all tokens and starts from 1. Leave empty to reset by hand.">
                <input type="time" value={form.autoResetTime} onChange={set('autoResetTime')} className="field" />
              </Field>
            </div>
          </div>
        </section>

        <section className="panel panel-pad">
          <h2 className="section-title">Holidays</h2>
          <p className="mt-1 mb-4 text-sm text-graphite">Nobody can take a token or book a visit on these days. A queue can be set to stay open.</p>
          <HolidayEditor holidays={form.holidays} onChange={holidays => { setEdits(f => ({ ...f, holidays })); setMessage(null); }} />
        </section>
        </div>

        <div className="space-y-4">
        <section className="panel panel-pad">
          <h2 className="section-title">Type of organisation</h2>
          <p className="mt-1 mb-4 text-sm text-graphite">
            {hasCustom ? <>You have your own queues, so customers see those. Edit them under <Link to="/admin/queues" className="link">Queues</Link>.</> : <>Sets the counters customers see. You can replace them under <Link to="/admin/queues" className="link">Queues</Link>.</>}
          </p>
          <div role="radiogroup" aria-label="Type of organisation" className="grid sm:grid-cols-2 gap-2">
            {Object.entries(INDUSTRY_PROFILES).map(([key, profile]) => (
              <button key={key} type="button" role="radio" aria-checked={form.industry === key} onClick={() => set('industry')({ target: { value: key } })} className="choice p-4">
                <span className="block font-semibold">{profile.name}</span>
                <span className="block mt-0.5 text-[13px] text-graphite">{profile.services.map(s => s.title).join(', ')}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="panel panel-pad">
          <h2 className="section-title mb-4">Rules for the line</h2>
          <div className="space-y-5">
            <Field label="Priority customers" hint="Taking turns keeps regular customers from waiting without end on a busy day.">
              <select value={form.priorityRatio} onChange={set('priorityRatio')} className="field">
                <option value="">Always go first</option>
                {[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n === 1 ? 'Take turns, one priority then one regular' : `Take turns, ${n} priority then one regular`}</option>)}
              </select>
            </Field>
            <label className="flex items-start gap-3 cursor-pointer">
              <input type="checkbox" checked={form.lastTokens} onChange={e => set('lastTokens')({ target: { value: e.target.checked } })} className="w-[18px] h-[18px] mt-0.5 shrink-0" />
              <span>
                <span className="block text-sm font-semibold">Stop giving tokens when the line fills the day</span>
                <span className="block field-hint">For queues with a closing time. Nobody waits for a counter that will close before their turn.</span>
              </span>
            </label>
          </div>
        </section>

        <KioskPanel />
        </div>

        <section className="panel panel-pad xl:col-span-2">
          <h2 className="section-title">Daily summary by email</h2>
          <p className="mt-1 mb-4 text-sm text-graphite">Tokens issued and served, waiting times, the busiest hour and the day's rating. Totals only, no customer names.</p>
          <div className="grid sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-x-4 gap-y-5">
            <Field label="Send it to" hint="Up to 5 addresses, separated by commas.">
              <input value={form.summaryEmails} onChange={set('summaryEmails')} disabled={!summary} maxLength={600} placeholder="manager@example.com" className="field" />
            </Field>
            <Field label="Every day at" hint="Pakistan time. If the queue resets earlier, it goes out just before that.">
              <input type="time" value={form.summaryTime} onChange={set('summaryTime')} disabled={!summary} className="field" />
            </Field>
          </div>
          {summary && !summary.emailReady && <Notice className="mt-4">The server has no email account yet, so nothing is sent. Add the SMTP settings from the deployment guide.</Notice>}
          {summary === false && <Notice tone="error" className="mt-4">These settings could not be loaded. Reload the page to change them.</Notice>}
          {sent && <Notice tone={sent[0]} className="mt-4">{sent[1]}</Notice>}
          {summary?.emailReady && summary.summaryEmails?.length > 0 && (
            <button type="button" onClick={sendNow} disabled={sending || 'summaryEmails' in edits} className="btn-secondary mt-4">{sending ? 'Sending…' : "Send today's now"}</button>
          )}
        </section>

        <div className="xl:col-span-2 space-y-4">
        {message && <Notice tone={message[0]}>{message[1]}</Notice>}
        <button disabled={saving || !form.orgName.trim()} className="btn-primary btn-lg">{saving ? 'Saving…' : 'Save settings'}</button>
        </div>
      </form>
    </Page>
  );
}
