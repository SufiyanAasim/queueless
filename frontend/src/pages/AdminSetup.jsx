import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { publishAppConfig, useAppConfig } from '../hooks/useAppConfig.js';
import { useQueues } from '../hooks/useQueues.js';
import { apiUpdateConfig } from '../services/api.js';
import { INDUSTRY_PROFILES } from '../utils/industry.js';
import { apiError } from '../utils/tokens.js';
import { Field, Notice, Page, PageHeader } from '../components/ui.jsx';

const CITIES = [
  'Karachi', 'Lahore', 'Islamabad', 'Rawalpindi', 'Faisalabad', 'Multan', 'Peshawar',
  'Quetta', 'Hyderabad', 'Gujranwala', 'Sialkot', 'Bahawalpur', 'Sargodha', 'Sukkur',
  'Abbottabad', 'Mardan', 'Gujrat', 'Larkana', 'Sheikhupura',
];

const toForm = (cfg) => ({
  industry: cfg.industry || 'general',
  orgName: cfg.orgName && cfg.orgName !== 'QueueLess' ? cfg.orgName : '',
  location: cfg.location || '',
  displayMessage: cfg.displayMessage || '',
  slaMinutes: cfg.slaMinutes ? String(cfg.slaMinutes) : '',
  autoResetTime: cfg.autoResetTime || '',
});

export default function AdminSetup() {
  const { user } = useAuth();
  const cfg = useAppConfig();
  const { hasCustom } = useQueues();
  const [edits, setEdits] = useState({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);

  if (!user) return <Navigate to="/admin/login" replace />;

  // Saved settings with this person's unsaved edits on top.
  const form = { ...toForm(cfg), ...edits };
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
    };
    try {
      await apiUpdateConfig(next.industry, next.orgName, next.location, next.displayMessage, next.slaMinutes, next.autoResetTime);
      publishAppConfig({ ...cfg, ...next });
      setEdits({});
      setMessage(['success', 'Settings saved.']);
    } catch (err) {
      setMessage(['error', apiError(err, 'The settings could not be saved. Please try again.')]);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Page>
      <PageHeader title="Settings" sub="How your organisation appears to customers, and how the queue behaves." />
      <form onSubmit={save} className="grid xl:grid-cols-2 gap-4 items-start">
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

        <section className="panel panel-pad xl:col-start-2 xl:row-start-1 xl:row-span-2">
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
          <h2 className="section-title mb-4">Display board and queue</h2>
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

        <div className="xl:col-span-2 space-y-4">
        {message && <Notice tone={message[0]}>{message[1]}</Notice>}
        <button disabled={saving || !form.orgName.trim()} className="btn-primary btn-lg">{saving ? 'Saving…' : 'Save settings'}</button>
        </div>
      </form>
    </Page>
  );
}
