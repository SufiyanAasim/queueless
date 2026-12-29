import { Icon } from './ui.jsx';

const TYPE_ICON = { queue: 'list', message: 'message', system: 'bell', ml: 'chart' };

export function NotificationIcon({ type }) {
  return <Icon name={TYPE_ICON[type] || 'bell'} className="mt-0.5 text-graphite" />;
}

export function timeAgo(ts) {
  if (!ts) return '';
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  if (s < 86400) return `${Math.floor(s / 3600)} h`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
