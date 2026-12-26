import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useDismiss } from '../hooks/useDismiss.js';
import { useNotifications } from '../hooks/useNotifications.js';
import { NotificationIcon, timeAgo } from './notificationParts.jsx';
import { Icon } from './ui.jsx';

export default function NotificationBell() {
  const { me, items, unread, open: openItem, markAll } = useNotifications();
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  if (!me) return null;

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen(o => !o)} className="btn-icon relative" aria-expanded={open}
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'} title="Notifications"
      >
        <Icon name="bell" />
        {unread > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-chip bg-accent text-on-accent text-[11px] font-bold grid place-items-center">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="popover fixed inset-x-3 top-20 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-80 z-50">
          <div className="px-4 py-2.5 flex items-center justify-between border-b border-rule">
            <span className="text-sm font-semibold">Notifications</span>
            {unread > 0 && <button onClick={markAll} className="btn-text">Mark all read</button>}
          </div>
          <div className="max-h-96 overflow-y-auto rows">
            {items.length === 0 ? (
              <p className="px-4 py-8 text-sm text-graphite text-center">Nothing new.</p>
            ) : items.slice(0, 30).map(n => (
              <button key={n.id} onClick={() => { setOpen(false); openItem(n); }} className={`w-full text-left px-4 py-3 flex gap-3 hover:bg-hover ${n.read ? '' : 'bg-accent-soft'}`}>
                <NotificationIcon type={n.type} />
                <span className="flex-1 min-w-0">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className={`text-sm truncate ${n.read ? '' : 'font-semibold'}`}>{n.title}</span>
                    <span className="text-xs text-graphite shrink-0">{timeAgo(n.createdAt)}</span>
                  </span>
                  {n.body && <span className="block text-[13px] text-graphite truncate">{n.body}</span>}
                </span>
              </button>
            ))}
          </div>
          <Link to="/notifications" onClick={() => setOpen(false)} className="block px-4 py-2.5 text-[13px] font-semibold text-center border-t border-rule hover:bg-hover">
            See all notifications
          </Link>
        </div>
      )}
    </div>
  );
}
