import { Navigate } from 'react-router-dom';
import { useStaff } from '../context/StaffContext.jsx';
import { apiStaffChangePassword } from '../services/api.js';
import { PasswordPage } from '../components/AccountForms.jsx';

export default function StaffChangePassword() {
  const { staff } = useStaff();
  return staff ? <PasswordPage save={apiStaffChangePassword} /> : <Navigate to="/staff/login" replace />;
}
