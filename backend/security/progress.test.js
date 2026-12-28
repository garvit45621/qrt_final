import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import WebSocket from 'ws';

// Keep test records and all external dispatches isolated from the campus.
delete process.env.DATABASE_URL;
process.env.SURAKSHA_DB_PATH = ':memory:';
process.env.SURAKSHA_PREVIEW = '1';
const { default: db, initDatabase } = await import('../db.js');
await initDatabase();
const { hashPassword, staffSessions } = await import('./staffAccess.js');
const { attachTrackingSocket } = await import('../services/sosTracking.js');
const { default: tracking } = await import('../routes/tracking.js');
const { default: sos } = await import('../routes/sos.js');
const { default: assignments } = await import('../routes/assignments.js');
const { default: staff } = await import('../routes/staff.js');
const { createRescuePlansRouter } = await import('../routes/rescuePlans.js');
const { generateLiveRescuePlan } = await import('../services/rescuePlanner.js');

test('campus admin tracks reassignment, reviewed Agnes plans, closure and socket reconnection', async t => {
  const app = express();
  app.use(express.json());
  app.use('/tracking', tracking);
  app.use('/sos', sos);
  app.use('/assignments', assignments);
  app.use('/staff', staff);
  app.use('/agnes', createRescuePlansRouter({
    generate: (context, deps) => generateLiveRescuePlan(context, {
      ...deps,
      routeLookup: async () => [{
        distance: 112, duration: 60, geometry: { coordinates: [[77, 12], [77, 12.001]] },
      }],
    }),
    advice: async () => ({ guidance: 'Review the route.' }),
  }));
  const server = app.listen(0, '127.0.0.1');
  attachTrackingSocket(server);
  const sockets = [];
  t.after(async () => {
    for (const socket of sockets) socket.terminate();
    await new Promise(resolve => server.close(resolve));
    db.close();
  });
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const tokens = {};
  const hash = hashPassword('isolated-progress-test');
  for (const [id, role, college = 'Campus One', demo = 0] of [
    ['student', 'student'], ['officer', 'officer'], ['first', 'qrt'], ['second', 'qrt'],
    ['supervisor', 'superadmin'], ['outsider', 'superadmin', 'Campus Two'],
    ['reference', 'superadmin', 'Campus One', 1],
  ]) {
    db.prepare('INSERT INTO users(id,name,role,college_name,is_demo,passkey) VALUES (?,?,?,?,?,?)')
      .run(id, id, role, college, demo, hash);
    tokens[id] = staffSessions.issue({ id, name: id, role });
  }
  db.prepare(`INSERT INTO dark_spots(id,title,location,lumens,severity,status,description,campus,latitude,longitude)
    VALUES ('unlit','Unlit passage','Path',10,'High','Reported','Test','campus one',12.0005,77)`).run();
  async function call(user, path, body, expected = 200, method = body ? 'POST' : 'GET') {
    const response = await fetch(base + path, {
      method, body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json', ...(user ? { Authorization: 'Bearer ' + tokens[user] } : {}) },
    });
    const result = await response.json();
    assert.equal(response.status, expected, path + ' ' + (result.error || response.status));
    return result;
  }
  async function connect(user) {
    const socket = new WebSocket(base.replace('http:', 'ws:') + '/api/tracking/socket', { origin: base });
    sockets.push(socket);
    await once(socket, 'open');
    socket.send(JSON.stringify({ token: tokens[user] }));
    const [data] = await once(socket, 'message', { signal: AbortSignal.timeout(3000) });
    assert.equal(JSON.parse(data).type, 'connected');
    return socket;
  }
  const outsider = await connect('outsider');
  let leaked = false;
  outsider.on('message', () => { leaked = true; });
  let socket = await connect('supervisor');
  const nextChange = async () => {
    const [data] = await once(socket, 'message', { signal: AbortSignal.timeout(3000) });
    const event = JSON.parse(data);
    assert.equal(event.type, 'tracking_changed');
    return event.sosId;
  };
  const start = () => call('student', '/tracking/start', { consent: true, latitude: 12.002, longitude: 77, accuracy: 8 }, 201);
  const created = nextChange();
  const { sosId } = await start();
  assert.equal(await created, sosId);
  const path = '/staff/progress?id=' + sosId;
  const snapshot = () => call('supervisor', path);
  await call(null, path, undefined, 401);
  for (const user of ['officer', 'student', 'first']) await call(user, path, undefined, 403);
  for (const user of ['outsider', 'reference']) {
    await call(user, path, undefined, 404);
    assert.deepEqual((await call(user, '/staff/progress')).incidents, []);
  }
  const first = (await snapshot()).incidents[0];
  assert.equal(first.status, 'pending');
  assert.ok(first.steps.triggered && first.steps.security_alert);
  assert.ok(!first.steps.acknowledged);
  socket.close();
  await once(socket, 'close');
  await call('officer', '/sos/' + sosId + '/acknowledge', {});
  socket = await connect('supervisor');
  const acknowledged = (await snapshot()).incidents[0];
  assert.ok(acknowledged.steps.acknowledged);
  assert.equal(acknowledged.officer, 'officer');
  const gps = nextChange();
  await call('student', '/tracking/' + sosId + '/location', { latitude: 12.001, longitude: 77, accuracy: 4 });
  assert.equal(await gps, sosId);
  const location = (await snapshot()).selected.location;
  assert.equal(location.latitude, 12.001);
  assert.equal(location.accuracy, 4);
  assert.ok(location.received_at);
  const assign = async (id, responder_id) =>
    (await call('officer', '/assignments', { emergency_id: id, responder_id }, 201)).assignment.id;
  const update = (id, actor, status) => call(actor, '/assignments/' + id + '/status', { status }, 200, 'PATCH');
  const initial = await assign(sosId, 'first');
  await update(initial, 'first', 'rejected');
  const rejected = await snapshot();
  assert.equal(rejected.incidents[0].responder, null);
  assert.ok(rejected.selected.branches[0].rejected);
  const replacement = await assign(sosId, 'second');
  const reassigned = await snapshot();
  assert.deepEqual(reassigned.selected.branches.map(b => b.unit), ['first', 'second']);
  assert.equal(reassigned.incidents[0].status, 'assigned');
  assert.equal(reassigned.incidents[0].responder, 'second');
  assert.ok(!reassigned.incidents[0].steps.accepted && !reassigned.incidents[0].steps.en_route);
  await update(replacement, 'second', 'accepted');
  assert.equal((await snapshot()).incidents[0].status, 'accepted');
  const { plan } = await call('second', '/agnes/rescue-plan', {
    sosId, origin: { latitude: 12, longitude: 77 }, routingConsent: true, aiConsent: true,
  });
  const proposed = (await snapshot()).selected.plan;
  assert.equal(proposed.reviewStatus, 'pending');
  assert.ok(!proposed.selected);
  assert.ok(proposed.generatedAt);
  assert.equal(proposed.hazards[0].title, 'Unlit passage');
  await call('second', '/agnes/rescue-plan/' + plan.id + '/review', { action: 'accepted', routeId: plan.routes[0].id });
  const reviewed = (await snapshot()).selected.plan;
  assert.equal(reviewed.reviewStatus, 'accepted');
  assert.equal(reviewed.reviewer, 'second');
  assert.equal(reviewed.selected, plan.routes[0].id);
  assert.equal(reviewed.route.distanceMeters, 112);
  assert.equal(reviewed.route.durationSeconds, 60);
  await call('second', '/assignments/' + replacement + '/notes', { note: 'Sensitive coordinates 12.001, 77' }, 201);
  for (const stage of ['en_route', 'arrived', 'resolved']) {
    const changed = nextChange();
    await update(replacement, 'second', stage);
    assert.equal(await changed, sosId);
    const row = (await snapshot()).incidents[0];
    assert.equal(row.status, stage);
    assert.ok(row.steps[stage]);
  }
  const ended = await snapshot();
  assert.equal(ended.selected.location, null);
  assert.equal(ended.selected.plan, null);
  assert.ok(ended.selected.history.some(e => e.action === 'agnes_plan_accepted'));
  assert.doesNotMatch(JSON.stringify(ended), /Sensitive coordinates|"latitude"|"longitude"/);
  const second = await start();
  await assign(second.sosId, 'first');
  await call('student', '/tracking/' + second.sosId + '/stop', {});
  const cancelled = await call('supervisor', '/staff/progress?id=' + second.sosId);
  const row = cancelled.incidents.find(a => a.id === second.sosId);
  assert.equal(row.status, 'cancelled');
  assert.ok(row.steps.cancelled && !row.steps.resolved && !row.steps.arrived);
  assert.equal(cancelled.selected.location, null);
  assert.equal(cancelled.selected.plan, null);
  assert.equal(leaked, false);
});
