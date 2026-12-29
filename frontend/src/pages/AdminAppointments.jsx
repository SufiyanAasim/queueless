import { useCallback, useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useQueues } from '../hooks/useQueues.js';
import { apiListAppointments, apiConfirmAppointment, apiCancelAppointment } from '../services/api.js';
import { apiError, localDate, parseLocalDate } from '../utils/tokens.js';
import Answers from '../components/Answers.jsx';
import FilterTabs from '../components/FilterTabs.jsx';
import { Chip, Empty, Loading, Notice, Page, PageHeader } from '../components/ui.jsx';

const STATUS = {
  pending: ['To confirm', 'warn'], confirmed: ['Confirmed', 'success'], missed: ['Missed', 'warn'], cancelled: ['Cancelled', ''],
};

export default function AdminAppointments() {
  const { user } = useAuth();
  const signedIn = Boolean(user);
  const { labelOf } = useQueues();
  const [items, setItems] = useState(null);
  const [filter, setFilter] = useState('pending');
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    try { setItems(await apiListAppointments()); }
    catch (e) { setError(apiError(e, 'The appointments could not be loaded.')); setItems(i => i || []); }
  }, []);
  useEffect(() => { if (signedIn) load(); }, [signedIn, load]);

  if (!user) return <Navigate to="/admin/login" replace />;

  const act = async (id, fn) => {
    setBusyId(id);
    setError(null);
    try { await fn(id); await load(); }
    catch (e) { setError(apiError(e, 'The appointment could not be updated.')); }
    finally { setBusyId(null); }
  };

  const all = items || [];
  const count = (s) => all.filter(a => a.status === s).length;
  const today = localDate();
  const byDay = {};
  all.filter(a => filter === 'all' || a.status === filter)
    .sort((a, b) => `${a.date} ${a.timeSlot}`.localeCompare(`${b.date} ${b.timeSlot}`))
    .forEach(a => { (byDay[a.date] ||= []).push(a); });
  // Today and later first, then past days with the latest on top.
  const days = Object.keys(byDay);
  const ordered = [...days.filter(d => d >= today), ...days.filter(d => d < today).reverse()];
  const dayName = (d) => {
    const name = parseLocalDate(d).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
    return d === today ? `Today, ${name}` : d < today ? `${name} (past)` : name;
  };

  return (
    <Page>
      <PageHeader title="Appointments" sub="Confirmed visits join the priority line at their time." />
      {error && <Notice tone="error" className="mb-4">{error}</Notice>}
      <FilterTabs
        label="Show appointments" value={filter} onChange={setFilter}
        options={[['pending', 'To confirm', count('pending')], ['confirmed', 'Confirmed', count('confirmed')], ['missed', 'Missed', count('missed')], ['cancelled', 'Cancelled', count('cancelled')], ['all', 'All', all.length]]}
      />
      {!items ? <Loading>Loading appointments</Loading> : ordered.length === 0 ? (
        <Empty title="Nothing here">{filter === 'pending' ? 'New booking requests show up in this list.' : 'No appointments match this filter.'}</Empty>
      ) : (
        <div className="space-y-5">
          {ordered.map(day => (
            <section key={day}>
              <h2 className="font-semibold mb-2">{dayName(day)}</h2>
              <ul className="panel rows">
                {byDay[day].map(a => {
                  const [text, tone] = STATUS[a.status] || [a.status, ''];
                  return (
                    <li key={a.id} className="px-5 py-3 flex flex-wrap items-center gap-x-5 gap-y-2">
                      <span className="w-14 text-lg font-semibold">{a.timeSlot}</span>
                      <span className="flex-1 min-w-[200px]">
                        <span className="block font-semibold break-words">{a.name}</span>
                        <span className="block text-sm text-graphite break-words">{[labelOf(a.service), a.phone, a.email].filter(Boolean).join(', ')}</span>
                        <Answers answers={a.answers} className="mt-1" />
                      </span>
                      <Chip tone={tone}>{text}</Chip>
                      <span className="flex gap-2">
                        {a.status === 'pending' && <button onClick={() => act(a.id, apiConfirmAppointment)} disabled={busyId === a.id} className="btn-primary btn-sm">Confirm</button>}
                        {(a.status === 'pending' || (a.status === 'confirmed' && day >= today)) && (
                          <button onClick={() => window.confirm(`Cancel the visit for ${a.name}?`) && act(a.id, apiCancelAppointment)} disabled={busyId === a.id} className="btn-secondary btn-sm">Cancel</button>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </Page>
  );
}
