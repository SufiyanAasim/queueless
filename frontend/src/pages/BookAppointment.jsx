import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext.jsx';
import { apiBookAppointment } from '../services/api.js';
import { refreshAppConfig, useAppConfig, useAppConfigReady } from '../hooks/useAppConfig.js';
import { useQueues } from '../hooks/useQueues.js';
import { getServiceLabel } from '../utils/industry.js';
import { isClosed } from '../utils/availability.js';
import { apiError, localDate, parseLocalDate } from '../utils/tokens.js';
import QuestionFields, { allAnswered, answersFor } from '../components/QuestionFields.jsx';
import ServicePicker from '../components/ServicePicker.jsx';
import { Field, Loading, Notice, Page, PageHeader, SplitPage } from '../components/ui.jsx';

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

const longDate = (ymd, locale) => parseLocalDate(ymd).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });

export default function BookAppointment() {
  const cfg = useAppConfig();
  const { t, locale } = useLanguage();
  const ready = useAppConfigReady();
  const { services } = useQueues();
  const [form, setForm] = useState(() => ({ name: '', service: null, date: firstOpenDate(), timeSlot: null, phone: '', email: '' }));
  const [answers, setAnswers] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [booked, setBooked] = useState(null);

  if (!ready) return <Loading>{t('Loading services')}</Loading>;

  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }));
  const service = services.some(s => s.id === form.service) ? form.service : services[0]?.id;
  const counter = services.find(s => s.id === service);
  const slots = form.date ? slotsFor(form.date).filter(slot => !isClosed(counter, cfg, slot, form.date)) : [];
  const holiday = counter?.openOnHolidays ? null : cfg.holidays?.find(h => h.date === form.date);
  const timeSlot = slots.includes(form.timeSlot) ? form.timeSlot : slots[0] || '';

  const submit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      setBooked(await apiBookAppointment({ ...form, service, timeSlot, answers: answersFor(counter?.questions, answers) }));
    } catch (err) {
      if (err.response?.data?.code === 'ANSWERS') refreshAppConfig(true);
      setError(t(apiError(err, 'Your request could not be sent. Please try again.')));
    } finally {
      setSubmitting(false);
    }
  };

  if (booked) {
    return (
      <SplitPage title={t('Request sent')} sub={t('Staff still need to confirm it. Once they do, you join the priority line at your time, so please arrive a few minutes early.')}>
        <div className="panel p-6 sm:p-8">
          <dl className="rows">
            {[
              ['When', `${longDate(booked.date, locale)}, ${booked.timeSlot}`],
              ['Service', t(getServiceLabel(booked.service, cfg.industry))],
              ['Name', booked.name],
              ['Reference', booked.id.slice(0, 8).toUpperCase()],
            ].map(([k, v]) => (
              <div key={k} className="flex gap-4 py-3"><dt className="w-24 text-graphite">{t(k)}</dt><dd className="font-semibold break-words min-w-0">{v}</dd></div>
            ))}
          </dl>
          <div className="mt-6 flex flex-wrap gap-2">
            <Link to="/" className="btn-primary">{t('Done')}</Link>
            <Link to="/take" className="btn-secondary">{t('Take a token for today')}</Link>
          </div>
        </div>
      </SplitPage>
    );
  }

  return (
    <Page>
      <PageHeader title={t('Book a visit')} sub={t('Ask for a time. Staff confirm each request.')} />
      <form onSubmit={submit} className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)] gap-5 items-start">
        <ServicePicker services={services} value={service} onChange={id => setForm(f => ({ ...f, service: id }))} />
        <div className="panel panel-pad space-y-5">
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('Day')}><input type="date" value={form.date} min={localDate()} onChange={set('date')} required className="field" /></Field>
            <Field label={t('Time')}>
              <select value={timeSlot} onChange={set('timeSlot')} disabled={!slots.length} required className="field">
                {slots.length === 0 && <option value="">{t('None left')}</option>}
                {slots.map(slot => <option key={slot} value={slot}>{slot}</option>)}
              </select>
            </Field>
          </div>
          {!slots.length && <Notice>{holiday?.name ? <>{t('Closed on this day')}: <bdi>{t(holiday.name)}</bdi></> : t('No times are left on this day. Please pick another one.')}</Notice>}
          <QuestionFields questions={counter?.questions} answers={answers} onChange={(id, value) => setAnswers(a => ({ ...a, [id]: value }))} />
          <Field label={t('Your name')}><input value={form.name} onChange={set('name')} required maxLength={100} autoComplete="name" placeholder={t('Full name')} className="field" /></Field>
          <Field label={t('Phone')} hint={t('Optional')}><input type="tel" value={form.phone} onChange={set('phone')} maxLength={30} autoComplete="tel" className="field" /></Field>
          <Field label={t('Email')} hint={t('Optional')}><input type="email" value={form.email} onChange={set('email')} maxLength={200} autoComplete="email" placeholder="you@example.com" className="field" /></Field>
          {error && <Notice tone="error">{error}</Notice>}
          <button disabled={submitting || !slots.length || !form.name.trim() || !allAnswered(counter?.questions, answers)} className="btn-primary btn-lg w-full">{t(submitting ? 'Sending…' : 'Request this time')}</button>
          <p className="text-sm text-graphite">{t('Coming today?')} <Link to="/take" className="link">{t('Take a token instead')}</Link></p>
        </div>
      </form>
    </Page>
  );
}
