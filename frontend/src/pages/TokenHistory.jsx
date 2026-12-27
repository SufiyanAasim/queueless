import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext.jsx';
import { Empty, SplitPage } from '../components/ui.jsx';

const KEY = 'queueless.tokenHistory';

function loadHistory() {
  try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; }
}

export default function TokenHistory() {
  const { t: tr, locale } = useLanguage();
  const [history, setHistory] = useState(loadHistory);

  const clear = () => {
    if (!window.confirm(tr('Clear the token list on this device?'))) return;
    localStorage.removeItem(KEY);
    setHistory([]);
  };

  return (
    <SplitPage
      title={tr('My tokens')} sub={tr('Kept on this device only. Clearing your browser data removes them.')}
      aside={history.length > 0 && <button onClick={clear} className="btn-secondary">{tr('Clear list')}</button>}
    >
      {history.length === 0 ? (
        <Empty title={tr('No tokens yet')} action={<Link to="/take" className="btn-primary">{tr('Take a token')}</Link>}>{tr('Tokens you take on this device show up here.')}</Empty>
      ) : (
        <div className="panel rows overflow-hidden">
          {history.map(t => (
            <Link key={t.id} to={`/token/${t.id}`} className="flex items-center gap-4 px-5 py-3.5 hover:bg-hover">
              <span className="w-24 text-2xl font-semibold tracking-[-0.03em]">{t.code || String(t.number).padStart(3, '0')}</span>
              <span className="flex-1 min-w-0">
                <span className="block font-semibold truncate">{tr(t.serviceLabel || t.service)}</span>
                <span className="block text-[13px] text-graphite">{t.issuedAt ? new Date(t.issuedAt).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' }) : tr('Unknown time')}</span>
              </span>
              <span className="text-sm font-semibold text-accent">{tr('Open')}</span>
            </Link>
          ))}
        </div>
      )}
    </SplitPage>
  );
}
