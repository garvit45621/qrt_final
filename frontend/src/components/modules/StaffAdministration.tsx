import { FormEvent, useEffect, useState } from 'react';
import { staffRequest } from '../../api/client';
const roles: Record<string, string> = { superadmin: 'System Admin', officer: 'Security Officer', qrt: 'QRT Responder', admin: 'Estates Admin' };
export function StaffAdministration() {
  const [users, setUsers] = useState<any[]>([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [id, setId] = useState(''), [name, setName] = useState(''), [role, setRole] = useState('officer'), [password, setPassword] = useState('');
  const [resetId, setResetId] = useState(''), [resetPassword, setResetPassword] = useState('');
  const [collegeName, setCollegeName] = useState('');
  const load = async () => { try { const result = await staffRequest('/staff'); setUsers(result.users); setCollegeName(result.collegeName); } catch (error) { setError((error as Error).message); } };
  useEffect(() => { void load(); }, []);
  const mutate = async (path: string, method: string, body: object) => {
    const account = users.find(user => path === `/staff/${encodeURIComponent(user.id)}`);
    if (account?.registration_pending && 'disabled' in body && body.disabled === false) body = { ...body, role: account.role };
    setBusy(true); setError(''); setMessage('');
    try { await staffRequest(path, { method, body: JSON.stringify(body) }); setMessage('Staff access updated. Existing sessions for changed accounts were revoked.'); await load(); return true; }
    catch (error) { setError((error as Error).message); return false; }
    finally { setBusy(false); }
  };
  const create = async (event: FormEvent) => { event.preventDefault(); if (await mutate('/staff', 'POST', { id, name, role, password })) { setId(''); setName(''); setPassword(''); } };
  return <div className="staff-administration">
    {error && <p role="alert">{error}</p>}{message && <p role="status">{message}</p>}
    <section className="loading-surface"><h2 className="text-2xl font-bold">Staff directory</h2><p className="my-3">Manage staff at {collegeName || 'your college'}.</p>
      <div className="staff-table-scroll"><table><thead><tr><th>Staff member</th><th>College & contact</th><th>Role</th><th>Access</th><th>Action</th></tr></thead><tbody>{users.map(user => <tr key={user.id}><td><strong>{user.name}</strong><br/><small>{user.id}</small></td><td>{user.college_name || 'Not provided'}<br/><small>{user.email}</small><br/><small>{user.mobile}</small></td><td><select aria-label={`Role for ${user.name}`} disabled={busy} value={user.role} onChange={event => mutate(`/staff/${encodeURIComponent(user.id)}`, 'PATCH', { role: event.target.value })}>{Object.entries(roles).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></td><td>{user.registration_pending ? 'Awaiting approval' : user.disabled ? 'Disabled' : 'Enabled'}</td><td><button disabled={busy} onClick={() => mutate(`/staff/${encodeURIComponent(user.id)}`, 'PATCH', { disabled: !user.disabled })}>{user.registration_pending ? 'Approve account' : user.disabled ? 'Enable' : 'Disable'}</button></td></tr>)}</tbody></table></div>
    </section>
    <div className="staff-form-grid"><section className="loading-surface"><h2 className="text-xl font-bold">Create staff account</h2><form className="staff-login-form" onSubmit={create}>
      <label htmlFor="new-staff-id">Staff ID</label><input id="new-staff-id" required pattern="[\w-]{3,80}" value={id} onChange={event => setId(event.target.value)}/>
      <label htmlFor="new-staff-name">Name</label><input id="new-staff-name" required value={name} onChange={event => setName(event.target.value)}/>
      <p className="account-field-hint">College: {collegeName || 'loading…'}</p>
      <label htmlFor="new-staff-role">Assigned role</label><select id="new-staff-role" value={role} onChange={event => setRole(event.target.value)}>{Object.entries(roles).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
      <label htmlFor="new-staff-password">Password (12+ characters)</label><input id="new-staff-password" required minLength={12} type="password" autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)}/><button className="primary-action" disabled={busy}>Create account</button>
    </form></section>
    <section className="loading-surface"><h2 className="text-xl font-bold">Reset staff password</h2><form className="staff-login-form" onSubmit={async event => { event.preventDefault(); if (await mutate(`/staff/${encodeURIComponent(resetId)}`, 'PATCH', { password: resetPassword })) setResetPassword(''); }}>
      <label htmlFor="reset-staff-id">Staff account</label><select id="reset-staff-id" required value={resetId} onChange={event => setResetId(event.target.value)}><option value="">Choose account</option>{users.map(user => <option key={user.id} value={user.id}>{user.name} ({user.id})</option>)}</select>
      <label htmlFor="reset-staff-password">New password (12+ characters)</label><input id="reset-staff-password" required minLength={12} type="password" autoComplete="new-password" value={resetPassword} onChange={event => setResetPassword(event.target.value)}/><button className="primary-action" disabled={busy}>Reset password</button>
    </form><h3 className="font-bold mt-8">Role permissions</h3><p className="mt-3">System Admin manages access and aggregate analytics. Security Officer manages dispatch. QRT Responder accesses assigned emergencies. Estates Admin manages infrastructure and prevention.</p></section></div>
  </div>;
}
