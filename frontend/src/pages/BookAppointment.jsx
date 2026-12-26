import { useState } from 'react';
import { Link } from 'react-router-dom';
import { apiBookAppointment } from '../services/api.js';
import { useAppConfig, useAppConfigReady } from '../hooks/useAppConfig.js';
import { useQueues } from '../hooks/useQueues.js';
import { getServiceLabel } from '../utils/industry.js';
import { apiError, localDate, parseLocalDate } from '../utils/tokens.js';
import ServicePicker from '../components/ServicePicker.jsx';
import { Field, Loading, Notice, Page, PageHeader } from '../components/ui.jsx';

const TIME_SLOTS = [
  '09:00', '09:30', '10:00', '10:30', '11:00', '11:30',
  '12:00', '12:30', '13:00', '13:30', '14:00', '14:30',
  '15:00', '15:30', '16:00', '16:30', '17:00',
];

/** Slots still ahead of us on that day. */
function slotsFor(date) {
  if (date !== localDate()) return TIME_SLOTS;
  const now = new Date();
  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  return TIME_SLOTS.filter(t => t > hhmm);
}

function firstOpenDate() {
  if (slotsFor(localDate()).length) return localDate();
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  return localDate(tomorrow);
}

const longDate = (ymd) => parseLocalDate(ymd).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

export default function BookAppointment() {
  const cfg = useAppConfig();
  const ready = useAppConfigReady();
  const { services } = useQueues();
  const [form, setForm] = useState(() => ({ name: '', service: null, date: firstOpenDate(), timeSlot: null, phone: '', email: '' }));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [booked, setBooked] = useState(null);

  if (!ready) return <Loading>Loading services</Loading>;

  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }));
  const service = services.some(s => s.id === form.service) ? form.service : services[0]?.id;
  const slots = slotsFor(form.date);
  const timeSlot = slots.includes(form.timeSlot) ? form.timeSlot : slots[0] || '';

  const submit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      setBooked(await apiBookAppointment({ ...form, service, timeSlot }));
    } catch (err) {
      setError(apiError(err, 'Your request could not be sent. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  if (booked) {
    return (
      <Page width="form">
        <div className="panel p-6 sm:p-8">
          <h1 className="page-title">Request sent</h1>
          <p className="mt-2 text-graphite">
            Staff still need to confirm it. Once they do, you join the priority line at your time, so please arrive a few minutes early.
          </p>
          <dl className="mt-6 border-t border-rule rows">
            {[
              ['When', `${longDate(booked.date)}, ${booked.timeSlot}`],
              ['Service', getServiceLabel(booked.service, cfg.industry)],
              ['Name', booked.name],
              ['Reference', booked.id.slice(0, 8).toUpperCase()],
            ].map(([k, v]) => (
              <div key={k} className="flex gap-4 py-3"><dt className="w-24 text-graphite">{k}</dt><dd className="font-semibold break-words min-w-0">{v}</dd></div>
            ))}
          </dl>
          <div className="mt-6 flex flex-wrap gap-2">
            <Link to="/" className="btn-primary">Done</Link>
            <Link to="/take" className="btn-secondary">Take a token for today</Link>
          </div>
        </div>
      </Page>
    );
  }

  return (
    <Page width="reading">
      <PageHeader title="Book a visit" sub="Ask for a time. Staff confirm each request." />
      <form onSubmit={submit} className="grid lg:grid-cols-[1.25fr_1fr] gap-4 items-start">
        <ServicePicker services={services} value={service} onChange={id => setForm(f => ({ ...f, service: id }))} />
        <div className="panel panel-pad space-y-5">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Day"><input type="date" value={form.date} min={localDate()} onChange={set('date')} required className="field" /></Field>
            <Field label="Time">
              <select value={timeSlot} onChange={set('timeSlot')} disabled={!slots.length} required className="field">
                {slots.length === 0 && <option value="">None left</option>}
                {slots.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Your name"><input value={form.name} onChange={set('name')} required maxLength={100} autoComplete="name" placeholder="Full name" className="field" /></Field>
          <Field label="Phone" hint="Optional"><input type="tel" value={form.phone} onChange={set('phone')} maxLength={30} autoComplete="tel" className="field" /></Field>
          <Field label="Email" hint="Optional"><input type="email" value={form.email} onChange={set('email')} maxLength={200} autoComplete="email" placeholder="you@example.com" className="field" /></Field>
          {error && <Notice tone="error">{error}</Notice>}
          <button disabled={submitting || !slots.length || !form.name.trim()} className="btn-primary btn-lg w-full">{submitting ? 'Sending…' : 'Request this time'}</button>
          <p className="text-sm text-graphite">Coming today? <Link to="/take" className="link">Take a token instead</Link></p>
        </div>
      </form>
    </Page>
  );
}
