import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useStaff } from '../context/StaffContext.jsx';
import SignIn from '../components/SignIn.jsx';

export default function StaffLogin() {
  const { staff, login, error, loading } = useStaff();
  const navigate = useNavigate();
  if (staff) return <Navigate to="/staff" replace />;

  return (
    <SignIn
      title="Staff sign in" sub="Open your counter and call customers." loading={loading} error={error}
      onSubmit={async (u, p) => { if (await login(u, p)) navigate('/staff'); }}
    >
      <Link to="/kiosk" className="link">Use a PIN instead</Link>
      <Link to="/admin/login" className="link">Admin sign in</Link>
    </SignIn>
  );
}
