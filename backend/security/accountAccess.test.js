import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
process.env.SURAKSHA_DB_PATH = ':memory:';
const { default: db, initDatabase } = await import('../db.js');
initDatabase();
const { createAccountAccessRouter } = await import('../routes/accountAccess.js');
const { default: auth } = await import('../routes/auth.js');
const { default: staff } = await import('../routes/staff.js');
const { hashPassword } = await import('./staffAccess.js');

test('signup approval, ID-only login and mobile recovery with expiry, limits and session revocation', async () => {
  let time = Date.now();
  const sent = [];
  let active = false;
  const verification = {
    configured: () => true,
    async send(mobile) { sent.push(mobile); active = true; },
    async check(mobile, code) { if (active && mobile === '+919876543210' && code === '123456') { active = false; return true; } return false; },
  };
  const app = express(); app.use(express.json());
  app.use('/auth', createAccountAccessRouter({ verification, now: () => time }), auth);
  app.use('/unconfigured', createAccountAccessRouter({ verification: { configured: () => false } }));
  app.use('/staff', staff);
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const request = async (path, body, token, method = 'POST') => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, data: await response.json() };
  };
  try {
    db.prepare('INSERT INTO users (id, name, role, passkey, college_name) VALUES (?, ?, ?, ?, ?)').run('approval-admin', 'Approver', 'superadmin', hashPassword('admin-test-password'), 'Test College');
    const admin = await request('/auth/login', { id: 'approval-admin', passkey: 'admin-test-password' });
    assert.equal(admin.status, 200);
    const person = { name: 'Person', email: 'person@example.com', password: 'person-password-123', role: 'student' };
    assert.equal((await request('/auth/signup', { ...person, role: 'superadmin' })).status, 400);
    assert.equal((await request('/auth/signup', person)).status, 201);
    const signed = await request('/auth/login', { id: person.email, passkey: person.password, portal: 'personnel' });
    assert.equal(signed.status, 200);
    assert.equal(signed.data.user.role, 'student');
    assert.equal((await request('/staff', null, signed.data.token, 'GET')).status, 403);
    assert.equal((await request('/auth/login', { id: person.email, passkey: person.password, portal: 'admin' })).status, 401);
    assert.equal((await request('/auth/login', { id: 'approval-admin', passkey: 'admin-test-password', portal: 'personnel' })).status, 401);
    assert.equal((await request('/auth/login', { id: 'approval-admin', passkey: 'admin-test-password', portal: 'admin' })).status, 200);
    const details = { id: 'signup-test', name: 'Test Person', mobile: '+91 9876543210', email: 'TEST@example.com', collegeName: ' Test College ', password: 'new-signup-password', role: 'qrt' };
    assert.equal((await request('/auth/signup', { ...details, role: undefined })).status, 400);
    assert.equal((await request('/auth/signup', { ...details, role: 'posh' })).status, 400);
    assert.equal((await request('/auth/signup', { ...details, mobile: '123' })).status, 400);
    assert.equal((await request('/auth/signup', details)).status, 201);
    assert.equal((await request('/auth/signup', details)).status, 409);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(details.id);
    assert.equal(user.mobile, '+919876543210'); assert.equal(user.email, 'test@example.com'); assert.equal(user.college_name, 'Test College');
    assert.equal(user.disabled, 1); assert.equal(user.registration_pending, 1); assert.equal(user.role, 'qrt');
    assert.notEqual(user.passkey, details.password);
    assert.equal((await request('/auth/login', { id: details.id, passkey: details.password })).status, 401);
    const pending = await request('/auth/password/request', { mobile: user.mobile });
    assert.equal(pending.status, 200); assert.equal(sent.length, 0);
    assert.equal((await request('/staff/signup-test', { disabled: false }, admin.data.token, 'PATCH')).status, 400);
    assert.equal((await request('/staff/signup-test', { disabled: false, role: 'officer' }, admin.data.token, 'PATCH')).status, 200);
    const login = await request('/auth/login', { id: details.id, passkey: details.password });
    assert.equal(login.status, 200); assert.equal(login.data.user.role, 'officer');
    assert.equal((await request('/auth/login', { id: details.id, passkey: details.password, role: 'superadmin' })).status, 401);
    assert.equal((await request('/auth/login', { id: details.id, passkey: details.password, role: 'officer' })).status, 200);
    const recovery = await request('/auth/password/request', { mobile: user.mobile });
    assert.deepEqual(sent, [user.mobile]);
    const reset = { requestId: recovery.data.requestId, code: '123456', password: 'replacement-password' };
    assert.equal((await request('/auth/password/reset', { ...reset, code: '000000' })).status, 400);
    assert.equal((await request('/auth/password/reset', reset)).status, 200);
    assert.equal((await request('/auth/verify', null, login.data.token, 'GET')).status, 401);
    assert.equal((await request('/auth/password/reset', reset)).status, 400);
    assert.equal((await request('/auth/login', { id: details.id, passkey: details.password })).status, 401);
    assert.equal((await request('/auth/login', { id: details.id, passkey: reset.password })).status, 200);
    const expired = await request('/auth/password/request', { mobile: user.mobile });
    time += 600001;
    assert.equal((await request('/auth/password/reset', { ...reset, requestId: expired.data.requestId })).status, 400);
    time += 900001;
    const locked = await request('/auth/password/request', { mobile: user.mobile });
    for (let i = 0; i < 5; i++) assert.equal((await request('/auth/password/reset', { ...reset, requestId: locked.data.requestId, code: '000000' })).status, 400);
    assert.equal((await request('/auth/password/reset', { ...reset, requestId: locked.data.requestId })).status, 400);
    await request('/auth/password/request', { mobile: user.mobile });
    await request('/auth/password/request', { mobile: user.mobile });
    assert.equal((await request('/auth/password/request', { mobile: user.mobile })).status, 429);
    const unknown = await request('/auth/password/request', { mobile: '+919000000000' });
    assert.equal(unknown.status, 200); assert.equal(unknown.data.message, recovery.data.message);
    assert.equal((await request('/unconfigured/password/request', { mobile: user.mobile })).status, 503);
  } finally { await new Promise(resolve => server.close(resolve)); db.close(); }
});
