import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext.jsx';
import { apiTakeToken } from '../services/api.js';
import { refreshAppConfig, useAppConfig, useAppConfigReady } from '../hooks/useAppConfig.js';
import { useQueueState } from '../hooks/useQueueState.js';
import { useQueues } from '../hooks/useQueues.js';
import { useNow } from '../components/LiveTimer.jsx';
import { serviceWaits, tokenCode } from '../utils/tokens.js';
import HolidayNotice from '../components/HolidayNotice.jsx';
import QuestionFields, { allAnswered, answersFor } from '../components/QuestionFields.jsx';
import ServicePicker from '../components/ServicePicker.jsx';
import { Field, Loading, Notice, Page, PageHeader } from '../components/ui.jsx';

export default function TakeToken() {
  const cfg = useAppConfig();
  const { t } = useLanguage();
  const ready = useAppConfigReady();
  const { services } = useQueues();
  const { state, tokens, loading, error: liveError } = useQueueState();
  const navigate = useNavigate();
  // Counters open and close while this page sits on a shared screen.
  useNow(30_000);

  const [picked, setPicked] = useState(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [priority, setPriority] = useState(false);
  const [groupSize, setGroupSize] = useState(1);
  const [answers, setAnswers] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  if (!ready) return <Loading>{t('Loading services')}</Loading>;

  // Worked out on every render, so a choice that is paused or removed while the
  // page is open can never be submitted.
  const paused = state?.pausedServices || [];
  const offered = serviceWaits(services, Object.values(tokens || {}), cfg, priority);
  const open = offered.filter(s => !paused.includes(s.id) && !s.reason);
  const selected = open.find(s => s.id === picked) || open[0] || null;

  const medical = cfg.industry === 'medical';
  const emergency = selected?.id === 'emergency';
  const queuePaused = state?.status === 'paused';

  const submit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const token = await apiTakeToken(selected.id, email.trim() || null, priority || emergency ? 'priority' : 'normal', groupSize, name, answersFor(selected.questions, answers));
      try { localStorage.setItem('queueless.myToken', JSON.stringify({ ...token, code: tokenCode(token, cfg.industry), serviceLabel: selected.title })); } catch { /* storage blocked */ }
      navigate(`/token/${token.id}`);
    } catch (err) {
      // The questions changed while this page was open.
      if (err.response?.data?.code === 'ANSWERS') refreshAppConfig(true);
      setError(t(err.response?.data?.error || 'Your token could not be issued. Check your connection and try again.'));
      setSubmitting(false);
    }
  };

  return (
    <Page>
      <PageHeader title={t('What do you need today?')} sub={t('Pick a service to join its queue.')} />
      <HolidayNotice />
      {queuePaused && <Notice className="mb-4">{t('The queue is paused. You can take a token as soon as it opens again.')}</Notice>}

      <form onSubmit={submit} className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)] gap-5 items-start">
        <ServicePicker services={offered} value={selected?.id} onChange={setPicked} paused={paused} showWaits={Boolean(!loading && !liveError && state)} />

        <div className="panel panel-pad space-y-5">
          <QuestionFields questions={selected?.questions} answers={answers} onChange={(id, value) => setAnswers(a => ({ ...a, [id]: value }))} />
          <Field label={t(medical ? 'Patient name' : 'Your name')} hint={t('Optional. Staff see it next to your number.')}>
            <input value={name} onChange={e => setName(e.target.value)} maxLength={100} autoComplete="name" placeholder={t('Full name')} className="field" />
          </Field>
          <Field label={t('Email')} hint={t('Optional. We send your number and its link.')}>
            <input type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" placeholder="you@example.com" className="field" />
          </Field>
          {!medical && (
            <div role="radiogroup" aria-label={t('People in your group')}>
              <span className="field-label">{t('People in your group')}</span>
              <div className="flex gap-2">
                {[1, 2, 3, 4, 5].map(n => (
                  <button key={n} type="button" role="radio" aria-checked={groupSize === n} onClick={() => setGroupSize(n)} className="choice w-[42px] h-[42px] text-center font-semibold">{n}</button>
                ))}
              </div>
            </div>
          )}
          {emergency ? (
            <Notice tone="error">{t('Emergency tokens are always called first.')}</Notice>
          ) : (
            <label className="flex items-start gap-3 cursor-pointer">
              <input type="checkbox" checked={priority} onChange={e => setPriority(e.target.checked)} className="w-[18px] h-[18px] mt-0.5 shrink-0" />
              <span>
                <span className="block text-sm font-semibold">{t('I need priority service')}</span>
                <span className="block text-[13px] text-graphite">{t('For elderly, disabled or pregnant customers, or a medical need.')}</span>
              </span>
            </label>
          )}
          {error && <Notice tone="error">{error}</Notice>}
          <button disabled={submitting || queuePaused || !selected || !allAnswered(selected.questions, answers)} className="btn-primary btn-lg w-full">
            {submitting ? t('Getting your token…') : selected ? t('Join {service}', { service: t(selected.title) }) : t('No service is open')}
          </button>
        </div>
      </form>
    </Page>
  );
}
