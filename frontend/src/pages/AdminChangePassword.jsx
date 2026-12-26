import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { apiAdminChangePassword } from '../services/api.js';
import { PasswordPage } from '../components/AccountForms.jsx';

export default function AdminChangePassword() {
  const { user } = useAuth();
  return user ? <PasswordPage save={apiAdminChangePassword} /> : <Navigate to="/admin/login" replace />;
}
