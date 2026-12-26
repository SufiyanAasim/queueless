import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Empty, Page, PageHeader } from '../components/ui.jsx';

const KEY = 'queueless.tokenHistory';

function loadHistory() {
  try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; }
}

export default function TokenHistory() {
  const [history, setHistory] = useState(loadHistory);

  const clear = () => {
    if (!window.confirm('Clear the token list on this device?')) return;
    localStorage.removeItem(KEY);
    setHistory([]);
  };

  return (
    <Page width="form">
      <PageHeader title="My tokens" sub="Kept on this device only. Clearing your browser data removes them.">
        {history.length > 0 && <button onClick={clear} className="btn-secondary btn-sm">Clear list</button>}
      </PageHeader>
      {history.length === 0 ? (
        <Empty title="No tokens yet" action={<Link to="/take" className="btn-primary">Take a token</Link>}>Tokens you take on this device show up here.</Empty>
      ) : (
        <div className="panel rows overflow-hidden">
          {history.map(t => (
            <Link key={t.id} to={`/token/${t.id}`} className="flex items-center gap-4 px-5 py-3.5 hover:bg-hover">
              <span className="w-24 text-2xl font-semibold tracking-[-0.03em]">{t.code || String(t.number).padStart(3, '0')}</span>
              <span className="flex-1 min-w-0">
                <span className="block font-semibold truncate">{t.serviceLabel || t.service}</span>
                <span className="block text-[13px] text-graphite">{t.issuedAt ? new Date(t.issuedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'Unknown time'}</span>
              </span>
              <span className="text-sm font-semibold text-accent">Open</span>
            </Link>
          ))}
        </div>
      )}
    </Page>
  );
}
