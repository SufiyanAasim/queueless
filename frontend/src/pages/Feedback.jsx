import { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext.jsx';
import { apiSubmitFeedback } from '../services/api.js';
import { apiError } from '../utils/tokens.js';
import { StarPicker } from '../components/StarRating.jsx';
import { Field, Notice, SplitPage } from '../components/ui.jsx';

export default function Feedback() {
  const { tokenId } = useParams();
  const { t } = useLanguage();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiSubmitFeedback(tokenId, rating, comment.trim() || null);
      setDone(true);
    } catch (err) {
      setError(t(apiError(err, 'Your feedback could not be sent. Please try again.')));
    } finally {
      setSubmitting(false);
    }
  };

  if (done) {
    return (
      <SplitPage title={t('Thank you')} sub={t('The team reads every response.')}>
        <div className="panel p-6 sm:p-8"><Link to="/" className="btn-primary">{t('Back to start')}</Link></div>
      </SplitPage>
    );
  }

  return (
    <SplitPage title={t('How was your visit?')} sub={t('Your name is not shown with your answer.')}>
      <form onSubmit={submit} className="panel panel-pad space-y-5">
        <div>
          <span className="field-label">{t('Overall')}</span>
          <StarPicker value={rating} onChange={setRating} />
        </div>
        <Field label={t('Comments')} hint={t('Optional, {n} characters left', { n: 500 - comment.length })}>
          <textarea value={comment} onChange={e => setComment(e.target.value)} rows={4} maxLength={500} placeholder={t('What went well, or what should change?')} className="field" />
        </Field>
        {error && <Notice tone="error">{error}</Notice>}
        <div className="flex gap-2">
          <button disabled={submitting || !rating} className="btn-primary">{t(submitting ? 'Sending…' : 'Send feedback')}</button>
          <Link to="/" className="btn-secondary">{t('Skip')}</Link>
        </div>
      </form>
    </SplitPage>
  );
}
