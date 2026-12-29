import { useState } from 'react';
import { useAppConfig } from '../hooks/useAppConfig.js';
import { branchLink } from '../utils/branch.js';
import { Field } from './ui.jsx';

export const PAPERS = [['80', 'Receipt paper, 80 mm'], ['58', 'Receipt paper, 58 mm'], ['off', 'No printer, show the number only']];

/** Makes the link for a tablet at the entrance. The choice lives in the link, so each device can differ. */
export default function KioskPanel() {
  const cfg = useAppConfig();
  const [paper, setPaper] = useState('80');
  const [copied, setCopied] = useState(false);
  const link = branchLink(`/self-service?paper=${paper}`, cfg);
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* the link can still be read */ }
  };
  return (
    <section className="panel panel-pad">
      <h2 className="section-title">Customer kiosk</h2>
      <p className="mt-1 mb-4 text-sm text-graphite">A screen at the entrance where visitors take a token themselves. Open this link on a tablet or a touch screen.</p>
      <Field label="Printer">
        <select value={paper} onChange={e => setPaper(e.target.value)} className="field">
          {PAPERS.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
        </select>
      </Field>
      <p className="mt-3 tile px-3 py-2 text-sm break-all">{link}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={copy} className="btn-secondary">{copied ? 'Link copied' : 'Copy link'}</button>
        <a href={link} target="_blank" rel="noreferrer" className="btn-secondary">Open the kiosk</a>
      </div>
    </section>
  );
}
