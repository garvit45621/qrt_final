import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createServer } from 'node:http';
import WebSocket from 'ws';
process.env.SURAKSHA_DB_PATH = ':memory:';
const { default: db, initDatabase } = await import('../db.js');
initDatabase();
const { staffSessions } = await import('./staffAccess.js');
const { default: assignments } = await import('../routes/assignments.js');
const { default: tracking } = await import('../routes/tracking.js');
const { default: sos } = await import('../routes/sos.js');
const { attachTrackingSocket } = await import('../services/sosTracking.js');

test('mobile GPS updates reach the officer map and require the SOS tracking token', async () => {
  const app = express();
  app.use(express.json());
  app.use('/sos', sos);
  const server = createServer(app);
  attachTrackingSocket(server);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const officer = staffSessions.issue({ id: 'security-map-officer', name: 'Officer', role: 'officer' });
  const socket = new WebSocket(base.replace('http:', 'ws:') + '/api/tracking/socket', { origin: base });
  const call = async (path, body, token) => {
    const response = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, data: await response.json() };
  };
  try {
    const connected = new Promise(resolve => socket.once('message', resolve));
    await new Promise(resolve => socket.once('open', resolve));
    socket.send(JSON.stringify({ token: officer }));
    await connected;
    const start = await call('/sos/trigger', { user_id: 'mobile-gps-test', user_name: 'GPS Test', latitude: 12.1, longitude: 77.1, accuracy: 8 });
    assert.equal(start.status, 201);
    const id = start.data.sosAlert.id;
    const token = start.data.trackingToken;
    assert.equal(typeof token, 'string');
    assert.equal((await call(`/sos/${id}/location`, { latitude: 12.2, longitude: 77.2 })).status, 401);
    assert.equal((await call(`/sos/${id}/location`, { latitude: 12.2, longitude: 77.2 }, 'wrong')).status, 401);
    const changed = new Promise(resolve => socket.once('message', resolve));
    assert.equal((await call(`/sos/${id}/location`, { latitude: 12.2, longitude: 77.2, accuracy: 5 }, token)).status, 200);
    assert.equal(JSON.parse((await changed).toString()).sosId, id);
    const map = await call('/sos/active', undefined, officer);
    const row = map.data.alerts.find(alert => alert.id === id);
    assert.equal(row.latitude, 12.2);
    assert.equal(row.longitude, 77.2);
    assert.equal(row.accuracy, 5);
    assert.equal((await call(`/sos/${id}/cancel`, {}, token)).status, 200);
    assert.equal((await call(`/sos/${id}/location`, { latitude: 12.3, longitude: 77.3 }, token)).status, 404);
    const withoutGps = await call('/sos/trigger', { user_id: 'mobile-no-gps', user_name: 'No GPS' });
    assert.equal(withoutGps.status, 201);
    assert.equal(withoutGps.data.sosAlert.latitude, null);
    const pending = (await call('/sos/active', undefined, officer)).data.alerts.find(alert => alert.id === withoutGps.data.sosAlert.id);
    assert.equal(pending.updated, null);
    assert.equal((await call(`/sos/${pending.id}/location`, { latitude: 12.4, longitude: 77.4 }, withoutGps.data.trackingToken)).status, 200);
    assert.equal((await call(`/sos/${pending.id}/cancel`, {}, withoutGps.data.trackingToken)).status, 200);
  } finally {
    socket.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test('consented SOS updates reach only the assigned responder and stop on cancellation', async () => {
  const app = express();
  app.use(express.json());
  app.use('/assignments', assignments);
  app.use('/tracking', tracking);
  const server = createServer(app);
  attachTrackingSocket(server);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const issue = (id, role) => staffSessions.issue({ id, name: id, role });
  const sender = issue('sender', 'officer'),
    responder = issue('qrt-a', 'qrt'),
    other = issue('qrt-b', 'qrt');
  db.prepare('INSERT INTO users (id, name, role, passkey) VALUES (?, ?, ?, ?)').run(
    'qrt-a',
    'QRT A',
    'qrt',
    'scrypt:test',
  );
  const request = async (path, token, body, method) => {
    const response = await fetch(base + path, {
      method: method || (body ? 'POST' : 'GET'),
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, data: await response.json() };
  };
  const socket = new WebSocket(base.replace('http:', 'ws:') + '/api/tracking/socket', { origin: base });
  try {
    const connected = new Promise((resolve) => socket.once('message', resolve));
    await new Promise((resolve) => socket.once('open', resolve));
    socket.send(JSON.stringify({ token: responder }));
    await connected;
    assert.equal(
      (await request('/tracking/start', sender, { consent: false, latitude: 1, longitude: 2 })).status,
      400,
    );
    const start = await request('/tracking/start', sender, {
      consent: true,
      latitude: 12,
      longitude: 77,
      accuracy: 10,
    });
    assert.equal(start.status, 201);
    const id = start.data.sosId;
    assert.equal((await request(`/tracking/${id}/latest`, responder)).status, 404);
    assert.equal(
      (await request('/assignments', sender, { emergency_id: id, responder_id: 'qrt-a' })).status,
      201,
    );
    assert.equal((await request('/tracking/mine', sender)).data.sosId, id);
    assert.equal((await request(`/tracking/${id}/latest`, other)).status, 404);
    assert.equal(
      (await request(`/tracking/${id}/location`, other, { latitude: 13, longitude: 78 })).status,
      404,
    );
    const changed = new Promise((resolve) => socket.once('message', resolve));
    assert.equal(
      (await request(`/tracking/${id}/location`, sender, { latitude: 13, longitude: 78 })).status,
      200,
    );
    assert.equal(JSON.parse((await changed).toString()).sosId, id);
    assert.equal((await request(`/tracking/${id}/latest`, responder)).data.location.latitude, 13);
    assert.equal((await request(`/tracking/${id}/history`, responder)).data.locations.length, 2);
    assert.equal((await request(`/tracking/${id}/stop`, sender, {})).status, 200);
    assert.equal((await request(`/tracking/${id}/latest`, responder)).status, 404);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sos_locations WHERE sos_id = ?').get(id).n, 0);
    const cancelled = (await request('/assignments', responder)).data.assignments[0];
    assert.equal(cancelled.emergency.latitude, undefined);
    assert.equal(cancelled.sos_status, 'CANCELLED');
    const student = issue('student', 'student');
    const second = await request('/tracking/start', student, { consent: true, latitude: 10, longitude: 20 });
    const sosId = second.data.sosId;
    assert.equal(
      (await request('/assignments', student, { emergency_id: sosId, responder_id: 'qrt-a' })).status,
      403,
    );
    const assigned = await request('/assignments', sender, { emergency_id: sosId, responder_id: 'qrt-a' });
    assert.equal(assigned.status, 201);
    for (const status of ['accepted', 'en_route', 'arrived', 'resolved']) {
      const result = await request(
        '/assignments/' + assigned.data.assignment.id + '/status',
        responder,
        { status },
        'PATCH',
      );
      assert.equal(result.status, 200);
    }
    assert.equal((await request('/tracking/' + sosId + '/history', responder)).status, 404);
    assert.equal(
      (await request('/tracking/' + sosId + '/location', student, { latitude: 10, longitude: 21 })).status,
      404,
    );
    assert.equal((await request('/tracking/mine', student)).data.sosId, null);
    assert.equal(db.prepare('SELECT latitude FROM sos_alerts WHERE id=?').get(sosId).latitude, 'redacted');
  } finally {
    socket.close();
    await new Promise((resolve) => server.close(resolve));
    db.close();
  }
});
