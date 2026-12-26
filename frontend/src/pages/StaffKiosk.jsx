import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useStaff } from '../context/StaffContext.jsx';
import { useAppConfig } from '../hooks/useAppConfig.js';
import { apiStaffPinLogin } from '../services/api.js';
import { apiError } from '../utils/tokens.js';
import { Wordmark } from '../components/ui.jsx';

const MAX_DIGITS = 6;
const MIN_DIGITS = 4;

export default function StaffKiosk() {
  const { staff, loginDirect } = useStaff();
  const cfg = useAppConfig();
  const navigate = useNavigate();
  const [pin, setPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (staff) navigate('/staff', { replace: true });
  }, [staff, navigate]);

  const submit = async (value) => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiStaffPinLogin(value);
      loginDirect(data.token, data.user);
    } catch (e) {
      setError(apiError(e, 'Sign in failed. Check the connection and try again.'));
      setPin('');
      setLoading(false);
    }
  };

  const press = (d) => {
    if (loading || pin.length >= MAX_DIGITS) return;
    setError(null);
    const next = pin + d;
    setPin(next);
    if (next.length === MAX_DIGITS) submit(next);
  };
  const erase = () => { setPin(p => p.slice(0, -1)); setError(null); };

  useEffect(() => {
    const onKey = (e) => {
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') erase();
      else if (e.key === 'Enter' && !loading && pin.length >= MIN_DIGITS) { e.preventDefault(); submit(pin); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const key = 'choice h-16 grid place-items-center text-2xl font-semibold';
  return (
    <main className="min-h-screen grid place-items-center p-4">
      <div className="panel w-full max-w-sm p-6 text-center">
        <Wordmark className="text-2xl" />
        <p className="mt-1.5 text-sm text-graphite">{cfg.orgName}</p>
        <h1 className="section-title mt-6">Enter your PIN</h1>
        <div role="status" aria-label={`${pin.length} digits entered`} className={`my-6 flex justify-center gap-3 ${error ? 'animate-shake' : ''}`}>
          {Array.from({ length: Math.max(pin.length, MIN_DIGITS) }, (_, i) => (
            <span key={i} className={`w-4 h-4 rounded-chip border-2 ${i < pin.length ? 'bg-accent border-accent' : 'border-field-line'}`} />
          ))}
        </div>
        <p role="alert" className="min-h-[20px] mb-3 text-sm font-medium text-accent">{error}</p>
        <div className="grid grid-cols-3 gap-2">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(d => <button key={d} onClick={() => press(d)} disabled={loading} className={key}>{d}</button>)}
          <button onClick={erase} disabled={loading || !pin} className={`${key} !text-sm`}>Erase</button>
          <button onClick={() => press('0')} disabled={loading} className={key}>0</button>
          <button onClick={() => submit(pin)} disabled={loading || pin.length < MIN_DIGITS} className="btn-primary h-16">{loading ? 'Checking…' : 'Sign in'}</button>
        </div>
        <Link to="/staff/login" className="link inline-block mt-6 text-sm">Use a username and password</Link>
      </div>
    </main>
  );
}
