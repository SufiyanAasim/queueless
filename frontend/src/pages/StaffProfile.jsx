import { Navigate } from 'react-router-dom';
import { useStaff } from '../context/StaffContext.jsx';
import { useQueues } from '../hooks/useQueues.js';
import { apiStaffProfile, apiUpdateStaffProfile } from '../services/api.js';
import { ProfilePage } from '../components/AccountForms.jsx';

export default function StaffProfile() {
  const { staff, updateStaff } = useStaff();
  const { labelOf } = useQueues();
  if (!staff) return <Navigate to="/staff/login" replace />;
  return (
    <ProfilePage
      username={staff.username} current={staff.displayName} facts={[['Counter', labelOf(staff.service)]]}
      hint="Shown in the menu and in the staff list." load={apiStaffProfile} save={apiUpdateStaffProfile} onSaved={updateStaff}
    />
  );
}
