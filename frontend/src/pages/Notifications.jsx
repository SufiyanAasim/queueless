import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useNotifications } from '../hooks/useNotifications.js';
import FilterTabs from '../components/FilterTabs.jsx';
import { NotificationIcon } from '../components/notificationParts.jsx';
import { Empty, Loading, Notice, Page, PageHeader } from '../components/ui.jsx';

const FILTERS = [['all', 'All'], ['unread', 'Unread'], ['queue', 'Queues'], ['message', 'Messages'], ['system', 'System']];

export default function Notifications() {
  const { me, items, unread, loading, error, open, markAll } = useNotifications();
  const [filter, setFilter] = useState('all');
  if (!me) return <Navigate to="/admin/login" replace />;

  const shown = items.filter(n => (filter === 'all' ? true : filter === 'unread' ? !n.read : n.type === filter));
  return (
    <Page>
      <PageHeader title="Notifications" sub={loading ? 'Loading' : unread ? `${unread} unread` : 'You are up to date.'}>
        {unread > 0 && <button onClick={markAll} className="btn-secondary">Mark all read</button>}
      </PageHeader>
      {error && <Notice tone="error" className="mb-4">Notifications could not be refreshed.</Notice>}
      <FilterTabs label="Show notifications" options={FILTERS} value={filter} onChange={setFilter} />
      {loading ? <Loading>Loading notifications</Loading> : shown.length === 0 ? <Empty title="Nothing here" /> : (
        <div className="panel rows overflow-hidden">
          {shown.map(n => (
            <button key={n.id} onClick={() => open(n)} className={`w-full text-left px-5 py-3.5 flex gap-4 hover:bg-hover ${n.read ? '' : 'bg-accent-soft'}`}>
              <NotificationIcon type={n.type} />
              <span className="flex-1 min-w-0">
                <span className="flex flex-wrap items-baseline justify-between gap-x-4">
                  <span className={n.read ? '' : 'font-semibold'}>{n.title}</span>
                  <span className="text-[13px] text-graphite">{new Date(n.createdAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</span>
                </span>
                {n.body && <span className="block text-sm text-graphite">{n.body}</span>}
              </span>
            </button>
          ))}
        </div>
      )}
    </Page>
  );
}
