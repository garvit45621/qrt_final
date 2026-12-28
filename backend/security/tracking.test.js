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
const { attachTrackingSocket } = await import('../services/sosTracking.js');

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
