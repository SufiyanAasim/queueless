import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { apiAdminProfile, apiUpdateAdminProfile } from '../services/api.js';
import { ProfilePage } from '../components/AccountForms.jsx';
import { ROLE_NAME } from '../utils/roles.js';

export default function AdminProfile() {
  const { user, updateUser } = useAuth();
  if (!user) return <Navigate to="/admin/login" replace />;
  return (
    <ProfilePage
      username={user.username} current={user.displayName} facts={[['Role', ROLE_NAME[user.role] || ROLE_NAME.admin]]}
      hint="Shown in the menu and to your team." load={apiAdminProfile} save={apiUpdateAdminProfile} onSaved={updateUser}
    />
  );
}
