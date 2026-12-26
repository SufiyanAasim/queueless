import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import SignIn from '../components/SignIn.jsx';

export default function AdminLogin() {
  const { user, login, error, loading } = useAuth();
  const navigate = useNavigate();
  if (user) return <Navigate to="/admin" replace />;

  return (
    <SignIn
      title="Admin sign in" sub="Manage counters, staff and reports." loading={loading} error={error}
      onSubmit={async (u, p) => { if (await login(u, p)) navigate('/admin'); }}
    >
      <Link to="/staff/login" className="link">Staff sign in</Link>
      <Link to="/" className="link">Customer site</Link>
    </SignIn>
  );
}
