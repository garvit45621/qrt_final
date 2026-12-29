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
  { id: 'admin', title: 'Admin', description: 'Manage campus safety, staff and oversight.', icon: Building2 },
];
const demoAccounts = [
  { role: 'officer', label: 'Security Officer', id: 'QRT-ALPHA-04', passkey: 'badge123', scope: 'personnel' as const },
  { role: 'superadmin', label: 'Admin', id: 'SUPER-GOV-01', passkey: 'super123', scope: 'admin' as const },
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
      {!signup && !recovery ? (
        <div className="sa-portal-blocks" aria-label="Direct portal logins">
          <button
            type="button"
            className="sa-portal-block"
            disabled={busy}
            onClick={() => directDemoLogin(demoAccounts[0])}
          >
            <div className="sa-portal-block-icon"><ShieldCheck size={22} strokeWidth={1.8} /></div>
            <div className="sa-portal-block-body">
              <strong>Security Officer</strong>
              <span>Monitor SOS alerts, live campus map &amp; dispatch QRT units.</span>
            </div>
            <ArrowRight size={18} className="sa-portal-block-arrow" />
          </button>

          <button
            type="button"
            className="sa-portal-block"
            disabled={busy}
            onClick={() => directDemoLogin(demoAccounts[1])}
          >
            <div className="sa-portal-block-icon"><Building2 size={22} strokeWidth={1.8} /></div>
            <div className="sa-portal-block-body">
              <strong>Admin</strong>
              <span>Track progress, safety heatmaps, user feedback &amp; analytics.</span>
            </div>
            <ArrowRight size={18} className="sa-portal-block-arrow" />
          </button>

          <div
            role="button"
            tabIndex={busy ? -1 : 0}
            aria-disabled={busy}
            className="sa-portal-block"
            onClick={() => !busy && directDemoLogin({ role: 'qrt', label: selectedQrtId, id: selectedQrtId, passkey: 'qrt123', scope: 'personnel' })}
            onKeyDown={(e) => {
              if (!busy && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                directDemoLogin({ role: 'qrt', label: selectedQrtId, id: selectedQrtId, passkey: 'qrt123', scope: 'personnel' });
              }
            }}
          >
            <div className="sa-portal-block-icon"><Radio size={22} strokeWidth={1.8} /></div>
            <div className="sa-portal-block-body">
              <strong>QRT Responder</strong>
              <span>Assigned SOS queue, Agnes Rescue Plan &amp; Medical AI.</span>
              <div className="sa-portal-qrt-row" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                <select
                  aria-label="Select QRT unit"
                  className="sa-portal-qrt-select"
                  value={selectedQrtId}
                  onChange={e => setSelectedQrtId(e.target.value)}
                  disabled={busy}
                >
                  {qrtDemoIds.map(qid => <option key={qid} value={qid}>{qid}</option>)}
                </select>
                <span style={{ fontSize: '11px', color: '#ac2141', fontWeight: 600 }}>Click block to open</span>
              </div>
            </div>
            <ArrowRight size={18} className="sa-portal-block-arrow" />
          </div>
        </div>
      ) : complete ? <a className="sa-primary" href="/login">Continue to sign in <ArrowRight size={17}/></a> : signup && !step ? <>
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
      {(signup || recovery) && <p className="sa-switch">Already have an account? <a href="/login">Sign In</a></p>}
      <footer className="sa-footer"><ShieldCheck size={14}/> Campus safety, connected.</footer>
    </main>
  </div>;
}
