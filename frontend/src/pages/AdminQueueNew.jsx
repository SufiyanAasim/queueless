import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { refreshAppConfig } from '../hooks/useAppConfig.js';
import { apiCreateQueue } from '../services/api.js';
import { apiError } from '../utils/tokens.js';
import QueueForm, { formToPayload } from '../components/QueueForm.jsx';
import { Page, PageHeader } from '../components/ui.jsx';

export default function AdminQueueNew() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  if (!user) return <Navigate to="/admin/login" replace />;

  const create = async (form) => {
    setBusy(true);
    setError(null);
    try {
      await apiCreateQueue(formToPayload(form));
      refreshAppConfig(true);
      navigate('/admin/queues');
    } catch (e) {
      setError(apiError(e, 'The queue could not be created.'));
      setBusy(false);
    }
  };

  return (
    <Page width="form" className="!mx-0">
      <PageHeader title="New queue" sub="Customers can take tokens for it as soon as it is created." />
      <div className="panel panel-pad">
        <QueueForm onSubmit={create} onCancel={() => navigate('/admin/queues')} busy={busy} submitLabel="Create queue" error={error} />
      </div>
    </Page>
  );
}
