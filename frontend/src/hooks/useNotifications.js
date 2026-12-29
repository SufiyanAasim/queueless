import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useStaff } from '../context/StaffContext.jsx';
import { db, ref, onValue } from '../firebase.js';
import { apiNotifications, apiMarkNotificationRead, apiMarkAllNotificationsRead } from '../services/api.js';
import { currentBranch, switchBranch } from '../utils/branch.js';
import { openDock } from '../utils/docks.js';

/** The signed-in person's notifications, refreshed whenever the server signals a change. */
export function useNotifications() {
  const { user } = useAuth();
  const { staff } = useStaff();
  const navigate = useNavigate();
  const me = user?.username || staff?.username || null;
  const [data, setData] = useState({ items: [], unread: 0, loading: true, error: false });

  const load = useCallback(async () => {
    try {
      const res = await apiNotifications();
      setData({ items: res.items || [], unread: res.unread || 0, loading: false, error: false });
    } catch {
      setData(d => ({ ...d, loading: false, error: true }));
    }
  }, []);

  useEffect(() => {
    if (!me) return undefined;
    load();
    return onValue(ref(db, 'signals/notifications'), load, () => {});
  }, [me, load]);

  const open = async (n) => {
    // News from another branch opens there.
    if (n.branch && n.branch !== currentBranch() && n.link?.startsWith('/')) {
      try { await apiMarkNotificationRead(n.id); } catch { /* stays unread */ }
      switchBranch(n.branch, n.link);
      return;
    }
    // Message notifications point at the messaging panel, not at a page.
    if (n.link === '#messages') openDock('messages');
    else if (n.link?.startsWith('/')) navigate(n.link);
    if (!n.read) {
      try { await apiMarkNotificationRead(n.id); } catch { /* stays unread */ }
      load();
    }
  };

  const markAll = async () => {
    try { await apiMarkAllNotificationsRead(); } catch { /* stays unread */ }
    load();
  };

  return { me, ...data, open, markAll };
}
