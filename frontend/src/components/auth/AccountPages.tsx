import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, LockKeyhole, ShieldCheck } from 'lucide-react';
import { apiLogin, staffRequest } from '../../api/client';
import { UserRole } from '../modules/RoleSimulatorBar';
import { SurakshaMark } from '../SurakshaMark';
import { FeatureDestination, workspaces } from './PortalGateway';

type Mode = 'login' | 'signup' | 'recovery';
interface Props {
  mode: Mode;
  onLogin: (role: UserRole, details: { name: string; id: string; isDemo?: boolean }, destination?: FeatureDestination) => void;
}

const demoAccounts = [
  { role: 'officer', label: 'Security Officer', id: 'QRT-ALPHA-04', passkey: 'badge123' },
  { role: 'qrt', label: 'QRT Responder', id: 'QRT-UNIT-02', passkey: 'qrt123' },
  { role: 'admin', label: 'Estates Admin', id: 'ADM-ESTATES-09', passkey: 'admin123' },
  { role: 'superadmin', label: 'System Admin', id: 'SUPER-GOV-01', passkey: 'super123' },
];

export function AccountPages({ mode, onLogin }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [requestId, setRequestId] = useState('');
  const [complete, setComplete] = useState(false);
  const [role, setRole] = useState(() => {
    const requested = new URLSearchParams(window.location.search).get('role');
    return workspaces.some(workspace => workspace.role === requested) ? requested! : '';
  });
  const [values, setValues] = useState({ name: '', id: '', mobile: '', email: '', collegeName: '', password: '', confirmPassword: '', code: '' });
  const title = mode === 'signup' ? 'Create your account.' : mode === 'recovery' ? 'Forgot your password?' : 'Welcome back.';
  useEffect(() => {
    const previous = document.title;
    document.title = `${mode === 'signup' ? 'Sign up' : mode === 'recovery' ? 'Reset password' : 'Log in'} | Suraksha`;
    return () => { document.title = previous; };
  }, [mode]);
  const field = (name: keyof typeof values, label: string, type = 'text', options: React.InputHTMLAttributes<HTMLInputElement> = {}) => <React.Fragment key={name}>
    <label htmlFor={'account-' + name}>{label}</label>
    <input id={'account-' + name} name={name} type={type} required disabled={busy} value={values[name]} onChange={event => setValues(current => ({ ...current, [name]: event.target.value }))} {...options}/>
  </React.Fragment>;
  const directDemoLogin = async (account: (typeof demoAccounts)[number]) => {
    if (busy) return;
    setError(''); setMessage('');
    setBusy(true);
    try {
      const result = await apiLogin(undefined, { id: account.id, passkey: account.passkey });
      if (!result.success) { setError(result.error); return; }
      const destination = new URLSearchParams(window.location.search).get('destination');
      onLogin(result.user.role, result.user, ['dispatch', 'community', 'admin'].includes(destination || '') ? destination as FeatureDestination : undefined);
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to complete this request. Please try again.'); }
    finally { setBusy(false); }
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError(''); setMessage('');
    if (mode === 'signup' && !role) { setError('Choose the staff role you are requesting.'); return; }
    if ((mode === 'signup' || (mode === 'recovery' && requestId)) && values.password !== values.confirmPassword) { setError('Passwords must match.'); return; }
    setBusy(true);
    try {
      if (mode === 'login') {
        const result = await apiLogin(undefined, { id: values.id.trim(), passkey: values.password });
        if (!result.success) { setError(result.error); return; }
        const destination = new URLSearchParams(window.location.search).get('destination');
        onLogin(result.user.role, result.user, ['dispatch', 'community', 'admin'].includes(destination || '') ? destination as FeatureDestination : undefined);
      } else if (mode === 'signup') {
        const { confirmPassword: _, code: __, ...details } = values;
        const result = await staffRequest('/auth/signup', { method: 'POST', body: JSON.stringify({ ...details, role }) });
        setMessage(result.message); setComplete(true);
      } else if (!requestId) {
        const result = await staffRequest('/auth/password/request', { method: 'POST', body: JSON.stringify({ mobile: values.mobile }) });
        setRequestId(result.requestId); setMessage(result.message);
      } else {
        const result = await staffRequest('/auth/password/reset', { method: 'POST', body: JSON.stringify({ requestId, code: values.code, password: values.password }) });
        setMessage(result.message); setComplete(true);
      }
      setValues(current => ({ ...current, password: '', confirmPassword: '', code: '' }));
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to complete this request. Please try again.'); }
    finally { setBusy(false); }
  };

  return <div className="gateway-page staff-login-page">
    <header className="staff-login-header">
      <a className="brand-lockup" href="/" aria-label="Suraksha home"><span className="brand-mark"><SurakshaMark size={34}/></span><span><strong>Suraksha</strong><small>Campus safety platform</small></span></a>
      <a className="staff-back-link" href="/"><ArrowLeft size={17}/> Back to home</a>
    </header>
    <main className="gateway-layout">
      <section className="gateway-form" aria-labelledby="account-heading">
        <nav className="account-tabs" aria-label="Account access"><a href="/login" aria-current={mode === 'login' ? 'page' : undefined}>Log in</a><a href="/signup" aria-current={mode === 'signup' ? 'page' : undefined}>Sign up</a></nav>
        <div className="eyebrow"><span className="eyebrow-line"/> Personnel access</div>
        <h1 id="account-heading">{title}</h1>
        <p className="gateway-intro">{mode === 'signup' ? 'Enter your details and choose the staff role you are requesting.' : mode === 'recovery' ? 'Use your registered mobile number to receive a password reset code.' : 'Log in with your ID and password.'}</p>
        {message && <p className="account-message" role="status">{message}</p>}
        {error && <p className="account-error" role="alert">{error}</p>}
        {mode === 'login' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '0.5rem', marginBottom: '1rem' }}>
            {demoAccounts.map(account => (
              <button key={account.role} type="button" className="secondary-action" disabled={busy} onClick={() => directDemoLogin(account)} style={{ padding: '0.6rem 0.75rem', borderRadius: '0.75rem', border: '1px solid #d6c8b8', background: '#faf5ee', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer', textAlign: 'left' }}>
                Direct login: {account.label}
              </button>
            ))}
          </div>
        )}
        {complete ? <a className="primary-action account-return" href="/login">Go to login <ArrowRight size={18}/></a> : <form className="staff-login-form" onSubmit={submit} aria-busy={busy}>
          {mode === 'signup' && <><label htmlFor="account-role">Staff role</label><select id="account-role" name="role" required disabled={busy} value={role} onChange={event => { setRole(event.target.value); setError(''); }}><option value="" disabled>Choose your role</option>{workspaces.map(workspace => <option key={workspace.role} value={workspace.role}>{workspace.title}</option>)}</select><small className="account-field-hint">Your requested role must be approved by a System Admin.</small></>}
          {mode === 'signup' && field('name', 'Full name', 'text', { maxLength: 120, autoComplete: 'name', pattern: '.*\\S.*' })}
          {mode !== 'recovery' && field('id', 'ID', 'text', { minLength: mode === 'signup' ? 3 : undefined, maxLength: 80, pattern: mode === 'signup' ? '(?:[A-Za-z0-9_]|-){3,80}' : undefined, autoComplete: 'username' })}
          {(mode === 'signup' || (mode === 'recovery' && !requestId)) && <>{field('mobile', 'Mobile number (with country code)', 'tel', { autoComplete: 'tel', placeholder: '+919876543210', maxLength: 25 })}<small className="account-field-hint">Use the number you can receive SMS on, including + and your country code.</small></>}
          {mode === 'signup' && <>{field('email', 'Email address', 'email', { maxLength: 254, autoComplete: 'email' })}{field('collegeName', 'College name', 'text', { maxLength: 200, autoComplete: 'organization', pattern: '.*\\S.*' })}</>}
          {mode === 'recovery' && requestId && field('code', 'SMS verification code', 'text', { inputMode: 'numeric', autoComplete: 'one-time-code', pattern: '[0-9]{4,10}', maxLength: 10 })}
          {(mode !== 'recovery' || requestId) && field('password', mode === 'recovery' ? 'New password' : 'Password', 'password', { autoComplete: mode === 'login' ? 'current-password' : 'new-password', minLength: mode === 'login' ? undefined : 12, maxLength: 512 })}
          {(mode === 'signup' || (mode === 'recovery' && requestId)) && <><small className="account-field-hint">Use at least 12 characters.</small>{field('confirmPassword', 'Confirm password', 'password', { autoComplete: 'new-password', minLength: 12, maxLength: 512 })}</>}
          {mode === 'login' && <a className="account-help-link" href="/forgot-password">Forgot password?</a>}
          <button className="primary-action" type="submit" disabled={busy}>{busy ? 'Please wait…' : mode === 'signup' ? 'Sign up' : mode === 'login' ? 'Log in' : requestId ? 'Reset password' : 'Send SMS code'} <ArrowRight size={18}/></button>
          {mode === 'recovery' && requestId && <button type="button" className="account-help-link" disabled={busy} onClick={() => { setRequestId(''); setError(''); setMessage(''); setValues(current => ({ ...current, code: '', password: '', confirmPassword: '' })); }}>Request a new code</button>}
        </form>}
        <p className="demo-note"><LockKeyhole size={15}/>{mode === 'signup' ? 'Staff access starts after administrator approval.' : 'Your workspace is determined by your assigned staff role.'}</p>
      </section>
      <aside className="access-info"><span className="access-info-icon"><ShieldCheck size={28}/></span><h2>Your campus.<br/>Your workspace.</h2><p>One place for campus teams to coordinate, respond and keep people safe.</p><p>New here? <a href="/signup">Create an account</a>. Already registered? <a href="/login">Log in</a>.</p></aside>
    </main>
  </div>;
}
