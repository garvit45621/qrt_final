import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Radio, ShieldCheck, Building2, Eye, EyeOff, Check } from 'lucide-react';
import { apiLogin, staffRequest } from '../../api/client';
import { UserRole } from '../modules/RoleSimulatorBar';
import { SurakshaMark } from '../SurakshaMark';
import { FeatureDestination } from './PortalGateway';
import './AccountPages.css';
const roles = [
  { id: 'qrt', title: 'QRT Responder', description: 'Respond to assigned emergencies.', icon: Radio },
  { id: 'officer', title: 'Security Officer', description: 'Coordinate alerts and campus response.', icon: ShieldCheck },
  { id: 'admin', title: 'Estates Admin', description: 'Manage infrastructure and prevention.', icon: Building2 },
];
const demoAccounts = [
  { role: 'officer', label: 'Security Officer', id: 'QRT-ALPHA-04', passkey: 'badge123', scope: 'personnel' as const },
  { role: 'admin', label: 'Estates Admin', id: 'ADM-ESTATES-09', passkey: 'admin123', scope: 'personnel' as const },
  { role: 'superadmin', label: 'System Admin', id: 'SUPER-GOV-01', passkey: 'super123', scope: 'admin' as const },
];
const qrtDemoIds = [
  'QRT-UNIT-01',
  'QRT-UNIT-02',
  'QRT-UNIT-03',
  'QRT-UNIT-04',
  'QRT-UNIT-05',
  'QRT-UNIT-06',
  'QRT-UNIT-07',
  'QRT-UNIT-08',
];
interface Props { mode: 'login' | 'admin' | 'signup' | 'recovery'; onLogin: (role: UserRole, details: { name: string; id: string; isDemo?: boolean }, destination?: FeatureDestination) => void; }
export function AccountPages({ mode, onLogin }: Props) {
  const [role, setRole] = useState('');
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [complete, setComplete] = useState(false);
  const [show, setShow] = useState(false);
  const [selectedQrtId, setSelectedQrtId] = useState('QRT-UNIT-02');
  const [requestId, setRequestId] = useState('');
  const [values, setValues] = useState({ name: '', identity: '', password: '', confirm: '', mobile: '', code: '' });
  const signup = mode === 'signup', recovery = mode === 'recovery';
  const chosen = roles.find(item => item.id === role);
  const directDemoLogin = async (account: (typeof demoAccounts)[number]) => {
    if (busy) return;
    setError(''); setMessage('');
    setBusy(true);
    try {
      const data = await apiLogin(undefined, { id: account.id, passkey: account.passkey }, account.scope);
      if (!data.success) { setError(data.error); return; }
      onLogin(data.user.role, data.user);
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to connect. Please try again.'); }
    finally { setBusy(false); }
  };
  const input = (key: keyof typeof values, label: string, type = 'text', autoComplete?: string) => <label className="sa-field" key={key}><span>{label}</span><input name={key} type={type} autoComplete={autoComplete} required disabled={busy} value={values[key]} maxLength={key === 'password' || key === 'confirm' ? 512 : 254} minLength={signup && (key === 'password' || key === 'confirm') ? 12 : undefined} onChange={event => setValues(current => ({ ...current, [key]: event.target.value }))}/></label>;
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setError('');
    if (busy) return;
    if ((signup || recovery && requestId) && values.password !== values.confirm) { setError('Passwords must match.'); return; }
    setBusy(true);
    try {
      if (signup) {
        const identity = values.identity.trim();
        const data = await staffRequest('/auth/signup', { method: 'POST', body: JSON.stringify({ name: values.name.trim(), ...(identity.includes('@') ? { email: identity } : { id: identity }), password: values.password, role }) });
        setMessage(data.message); setComplete(true);
      } else if (recovery) {
        const data = await staffRequest(requestId ? '/auth/password/reset' : '/auth/password/request', { method: 'POST', body: JSON.stringify(requestId ? { requestId, code: values.code, password: values.password } : { mobile: values.mobile }) });
        setMessage(data.message); if (requestId) setComplete(true); else setRequestId(data.requestId);
      } else {
        const data = await apiLogin(undefined, { id: values.identity.trim(), passkey: values.password }, mode === 'admin' ? 'admin' : 'personnel');
        if (!data.success) { setError(data.error); return; }
        if (data.user.role === 'student') {
          setError('The Student web portal has been removed. Use the Suraksha mobile app for student SOS and reporting.');
          return;
        }
        onLogin(data.user.role, data.user);
      }
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to connect. Please try again.'); }
    finally { setBusy(false); }
  };
  return <div className="sa-page">
    <a className="sa-home" href="/"><ArrowLeft size={16}/> Back to home</a>
    <main className={'sa-card' + (signup && !step ? ' sa-card-wide' : '')}>
      <a className="sa-brand" href="/" aria-label="Suraksha home"><SurakshaMark size={39}/><span>Suraksha</span></a>
      <header className="sa-heading"><h1>{signup ? 'Create Account' : recovery ? 'Reset password' : mode === 'admin' ? 'Admin sign in' : 'Welcome back'}</h1><p>{signup ? 'A safer campus starts with you.' : recovery ? 'Recover access to your account.' : 'Your safety, our priority.'}</p></header>
      {error && <p className="sa-error" role="alert">{error}</p>}{message && <p className="sa-message" role="status">{message}</p>}
      {!signup && !recovery && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '0.5rem', marginBottom: '1rem' }}>
          {demoAccounts.map(account => (
            <button key={account.role} type="button" disabled={busy} onClick={() => directDemoLogin(account)} style={{ padding: '0.6rem 0.75rem', borderRadius: '0.75rem', border: '1px solid #d6c8b8', background: '#faf5ee', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer', textAlign: 'left', color: '#1f1b16' }}>
              Direct login: {account.label}
            </button>
          ))}
          <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center' }}>
            <select aria-label="Select QRT unit" value={selectedQrtId} onChange={e => setSelectedQrtId(e.target.value)} disabled={busy} style={{ padding: '0.55rem 0.4rem', borderRadius: '0.75rem', border: '1px solid #d6c8b8', background: '#fff', fontSize: '0.75rem', fontWeight: 600, color: '#1f1b16' }}>
              {qrtDemoIds.map(qid => <option key={qid} value={qid}>{qid}</option>)}
            </select>
            <button type="button" disabled={busy} onClick={() => directDemoLogin({ role: 'qrt', label: selectedQrtId, id: selectedQrtId, passkey: 'qrt123', scope: 'personnel' })} style={{ flex: 1, padding: '0.6rem 0.6rem', borderRadius: '0.75rem', border: '1px solid #d6c8b8', background: '#faf5ee', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer', textAlign: 'left', color: '#1f1b16' }}>
              Direct login: QRT
            </button>
          </div>
        </div>
      )}
      {complete ? <a className="sa-primary" href="/login">Continue to sign in <ArrowRight size={17}/></a> : signup && !step ? <>
        <fieldset className="sa-roles"><legend>How will you use Suraksha?</legend><div className="sa-role-grid">{roles.map(({ id, title, description, icon: Icon }) => <label key={id} className={'sa-role' + (role === id ? ' selected' : '')}><input type="radio" name="role" value={id} checked={role === id} onChange={() => setRole(id)}/><Icon size={24} strokeWidth={1.6}/><strong>{title}</strong><span>{description}</span>{role === id && <Check className="sa-check" size={17}/>}</label>)}</div></fieldset>
        <button className="sa-primary" disabled={!role} onClick={() => setStep(1)}>Continue <ArrowRight size={17}/></button>
      </> : <form onSubmit={submit} aria-busy={busy} className="sa-form">
        {signup && <><div className="sa-selected"><span>{chosen?.title}</span><button type="button" onClick={() => { setStep(0); setError(''); }}>Change</button></div>{input('name', 'Full name', 'text', 'name')}</>}
        {!recovery && input('identity', 'Email or username', 'text', 'username')}
        {recovery && !requestId && input('mobile', 'Registered mobile number', 'tel', 'tel')}
        {recovery && requestId && input('code', 'SMS verification code', 'text', 'one-time-code')}
        {(!recovery || requestId) && <div className="sa-password">{input('password', recovery ? 'New password' : 'Password', show ? 'text' : 'password', signup || recovery ? 'new-password' : 'current-password')}<button type="button" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)}>{show ? <EyeOff size={18}/> : <Eye size={18}/>}</button></div>}
        {(signup || recovery && requestId) && <>{input('confirm', 'Confirm password', 'password', 'new-password')}<small>Use at least 12 characters.{signup && role !== 'student' ? ' This role requires System Admin approval.' : ''}</small></>}
        {!signup && !recovery && <a className="sa-forgot" href="/forgot-password">Forgot password?</a>}
        <button className="sa-primary" disabled={busy} type="submit">{busy ? 'Please wait…' : signup ? 'Create Account' : recovery ? requestId ? 'Reset password' : 'Send code' : 'Sign In'}<ArrowRight size={17}/></button>
      </form>}
      {!signup && !recovery && <><div className="sa-admin"><a href={mode === 'admin' ? '/login' : '/admin/login'}>{mode === 'admin' ? 'Back to personnel sign in' : 'Sign In as Admin'}</a></div><p className="sa-switch">New to Suraksha? <a href="/signup">Create Account</a></p></>}
      {(signup || recovery) && <p className="sa-switch">Already have an account? <a href="/login">Sign In</a></p>}
      <footer className="sa-footer"><ShieldCheck size={14}/> Campus safety, connected.</footer>
    </main>
  </div>;
}
