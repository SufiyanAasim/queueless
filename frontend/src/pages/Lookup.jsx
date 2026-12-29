import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext.jsx';
import { useAppConfig } from '../hooks/useAppConfig.js';
import { getServiceLabel } from '../utils/industry.js';
import { tokenCode } from '../utils/tokens.js';
import { Field, SplitPage } from '../components/ui.jsx';

function readSaved() {
  try { return JSON.parse(localStorage.getItem('queueless.myToken') || 'null'); } catch { return null; }
}

/** Accepts a bare token ID or a whole pasted link. */
function parseTokenId(text) {
  const link = text.match(/\/token\/([^/?#\s]+)/);
  return (link ? link[1] : text).trim();
}

export default function Lookup() {
  const cfg = useAppConfig();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [saved] = useState(readSaved);
  const [text, setText] = useState('');
  const id = parseTokenId(text);

  return (
    <SplitPage title={t('Find my token')} sub={t('Open the token you took on this device, or paste the link you were given.')}>
      <div className="panel panel-pad">
        {saved && (
          <div className="flex items-center justify-between gap-4 pb-5 mb-5 border-b border-rule">
            <div>
              <div className="label">{t('Taken on this device')}</div>
              <div className="text-3xl font-semibold tracking-[-0.03em]">{saved.code || tokenCode(saved, cfg.industry)}</div>
              <div className="text-sm text-graphite">{t(saved.serviceLabel || getServiceLabel(saved.service, cfg.industry))}</div>
            </div>
            <Link to={`/token/${saved.id}`} className="btn-primary">{t('Open')}</Link>
          </div>
        )}
        <form onSubmit={e => { e.preventDefault(); if (id) navigate(`/token/${encodeURIComponent(id)}`); }} className="flex flex-wrap items-end gap-2">
          <Field label={t('Token link or ID')} className="flex-1 min-w-[240px]">
            <input value={text} onChange={e => setText(e.target.value)} placeholder={t('Paste it here')} className="field" />
          </Field>
          <button disabled={!id} className={saved ? 'btn-secondary' : 'btn-primary'}>{t('Find it')}</button>
        </form>
      </div>
      <p className="mt-4 text-sm text-graphite">{t('Older tokens from this device are here:')} <Link to="/history" className="link">{t('My tokens')}</Link></p>
    </SplitPage>
  );
}
