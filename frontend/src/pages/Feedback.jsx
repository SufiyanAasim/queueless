import { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { apiSubmitFeedback } from '../services/api.js';
import { apiError } from '../utils/tokens.js';
import { StarPicker } from '../components/StarRating.jsx';
import { Field, Notice, Page, PageHeader } from '../components/ui.jsx';

export default function Feedback() {
  const { tokenId } = useParams();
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
      setError(apiError(err, 'Your feedback could not be sent. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  if (done) {
    return (
      <Page width="form">
        <div className="panel p-6 sm:p-8">
          <h1 className="page-title">Thank you</h1>
          <p className="mt-2 text-graphite">The team reads every response.</p>
          <Link to="/" className="btn-primary mt-5">Back to start</Link>
        </div>
      </Page>
    );
  }

  return (
    <Page width="form">
      <PageHeader title="How was your visit?" sub="Your name is not shown with your answer." />
      <form onSubmit={submit} className="panel panel-pad space-y-5">
        <div>
          <span className="field-label">Overall</span>
          <StarPicker value={rating} onChange={setRating} />
        </div>
        <Field label="Comments" hint={`Optional, ${500 - comment.length} characters left`}>
          <textarea value={comment} onChange={e => setComment(e.target.value)} rows={4} maxLength={500} placeholder="What went well, or what should change?" className="field" />
        </Field>
        {error && <Notice tone="error">{error}</Notice>}
        <div className="flex gap-2">
          <button disabled={submitting || !rating} className="btn-primary">{submitting ? 'Sending…' : 'Send feedback'}</button>
          <Link to="/" className="btn-secondary">Skip</Link>
        </div>
      </form>
    </Page>
  );
}
