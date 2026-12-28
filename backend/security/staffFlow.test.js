import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
process.env.SURAKSHA_DB_PATH = ':memory:';
const { default: db, initDatabase } = await import('../db.js');
initDatabase();
const { hashPassword } = await import('./staffAccess.js');
const { default: auth } = await import('../routes/auth.js');
const { default: assignments } = await import('../routes/assignments.js');
const { default: incidents } = await import('../routes/incidents.js');
const { default: staff } = await import('../routes/staff.js');
const { default: maintenance } = await import('../routes/maintenance.js');
const { default: analytics } = await import('../routes/analytics.js');

test('staff login, confidential role guards, responder isolation and lifecycle over HTTP', async () => {
  const app = express();
  app.use(express.json());
  app.use('/auth', auth); app.use('/assignments', assignments); app.use('/posh', (req, res) => res.status(410).json({ error: 'Removed' }));
  app.use('/incidents', incidents);
  app.use('/staff', staff);
  app.use('/maintenance', maintenance);
  app.use('/analytics', analytics);
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const request = async (path, token, method = 'GET', body) => {
    const response = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: response.status, data: await response.json() };
  };
  try {
    const tokens = {};
    for (const [id, role] of [['officer-test', 'officer'], ['estates-test', 'admin'], ['responder-a', 'qrt'], ['responder-b', 'qrt'], ['system-test', 'superadmin']]) {
      db.prepare('INSERT INTO users (id, name, role, passkey) VALUES (?, ?, ?, ?)').run(id, id, role, hashPassword('test-password-only'));
      const login = await request('/auth/login', null, 'POST', { id, role, passkey: 'test-password-only' });
      assert.equal(login.status, 200); tokens[id] = login.data.token;
    }
    assert.equal((await request('/auth/login', null, 'POST', { id: 'QRT-ALPHA-04', role: 'officer', passkey: 'badge123' })).status, 401);
    assert.equal((await request('/posh/cases')).status, 410);
    assert.equal((await request('/auth/login', null, 'POST', { id: 'ICC-DESHMUKH-KEY', role: 'posh', passkey: 'posh123' })).status, 400);
    assert.equal((await request('/incidents')).status, 401);
    assert.equal((await request('/incidents', tokens['system-test'])).status, 403);
    const officerReports = (await request('/incidents', tokens['officer-test'])).data.incidents;
    assert.ok(officerReports.every(item => !/posh|icc|harass|stalking|sexual/i.test(`${item.category} ${item.committee}`)));
    assert.equal((await request('/incidents', null, 'POST', { category: 'Unsafe Infrastructure', description: 'Isolated test report', location: 'Test campus' })).status, 201);
    const created = await request('/assignments', tokens['officer-test'], 'POST', { emergency_id: 'CASE-2026-8941', responder_id: 'responder-a' });
    assert.equal(created.status, 201);
    const id = created.data.assignment.id;
    assert.equal(created.data.assignment.status, 'assigned');
    assert.equal((await request('/assignments', tokens['officer-test'], 'POST', { emergency_id: 'CASE-2026-8941', responder_id: 'responder-b' })).status, 409);
    assert.ok(created.data.assignment.route.waypoints.length);
    assert.equal((await request('/assignments', tokens['responder-b'])).data.assignments.length, 0);
    assert.equal((await request(`/assignments/${id}/status`, tokens['responder-b'], 'PATCH', { status: 'accepted' })).status, 404);
    assert.equal((await request(`/assignments/${id}/status`, tokens['responder-a'], 'PATCH', { status: 'resolved' })).status, 409);
    for (const status of ['accepted', 'en_route', 'arrived', 'resolved']) {
      const updated = await request(`/assignments/${id}/status`, tokens['responder-a'], 'PATCH', { status });
      assert.equal(updated.status, 200); assert.equal(updated.data.assignment.status, status);
    }
    assert.equal((await request('/assignments', tokens['responder-a'])).data.assignments[0].history.length, 5);
    assert.equal(db.prepare('SELECT status FROM incidents WHERE id = ?').get('CASE-2026-8941').status, 'Resolved');
    assert.equal((await request('/analytics/charts')).status, 401);
    const charts = await request('/analytics/charts', tokens['officer-test']);
    assert.equal(charts.status, 200);
    assert.equal(charts.data.categories.reduce((sum, item) => sum + item.count, 0), charts.data.total);
    assert.equal(charts.data.hours.reduce((sum, item) => sum + item.count, 0), charts.data.dated);
    assert.equal(charts.data.response.resolved, 1);
    assert.equal(charts.data.response.arrivalSamples, 1);
    await request('/auth/logout', tokens['responder-a'], 'POST');
    assert.equal((await request('/assignments', tokens['responder-a'])).status, 401);
    assert.equal((await request('/staff', tokens['officer-test'])).status, 403);
    const directory = await request('/staff', tokens['system-test']);
    assert.equal(directory.status, 200);
    assert.ok(directory.data.users.every(user => !('passkey' in user)));
    assert.equal((await request('/staff', tokens['system-test'], 'POST', { id: 'new-estates', name: 'Test Estates', role: 'admin', password: 'test-password-only' })).status, 201);
    assert.equal((await request('/staff/system-test', tokens['system-test'], 'PATCH', { disabled: true })).status, 409);
    assert.equal((await request('/staff/responder-b', tokens['system-test'], 'PATCH', { disabled: true })).status, 200);
    assert.equal((await request('/assignments', tokens['responder-b'])).status, 401);
    assert.equal((await request('/auth/login', null, 'POST', { id: 'responder-b', role: 'qrt', passkey: 'test-password-only' })).status, 401);
    assert.equal((await request('/staff/new-estates', tokens['system-test'], 'PATCH', { role: 'student' })).status, 400);
    assert.equal((await request('/maintenance', tokens['officer-test'])).status, 403);
    const task = await request('/maintenance', tokens['estates-test'], 'POST', { hazard_id: 'DS-101', assignee: 'Test electrical team', notes: 'Repair test fixture' });
    assert.equal(task.status, 201);
    assert.equal((await request('/maintenance', tokens['estates-test'], 'POST', { hazard_id: 'DS-101', assignee: 'Duplicate owner' })).status, 409);
    assert.equal((await request(`/maintenance/${task.data.task.id}`, tokens['estates-test'], 'PATCH', { status: 'in_progress' })).status, 200);
    assert.equal((await request(`/maintenance/${task.data.task.id}`, tokens['estates-test'], 'PATCH', { status: 'resolved' })).status, 200);
    const maintenanceRecords = (await request('/maintenance', tokens['estates-test'])).data;
    assert.equal(maintenanceRecords.tasks[0].status, 'resolved');
    assert.equal(maintenanceRecords.hazards.find(hazard => hazard.id === 'DS-101').status, 'Resolved');
  } finally { await new Promise(resolve => server.close(resolve)); db.close(); }
});
