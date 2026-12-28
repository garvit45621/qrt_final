import {canObserve} from '../routes/progress.js';
import { WebSocketServer, WebSocket } from 'ws';
import { staffSessions } from '../security/staffAccess.js';
import db from '../db.js';
import { dbGet, dbRun } from '../db/adapter.js';
import { isPostgresConfigured } from '../db/postgres.js';

db.exec(`CREATE TABLE IF NOT EXISTS sos_tracking (
  sos_id TEXT PRIMARY KEY, user_id TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, started_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS sos_locations (
  id INTEGER PRIMARY KEY AUTOINCREMENT, sos_id TEXT NOT NULL, user_id TEXT NOT NULL,
  latitude REAL NOT NULL, longitude REAL NOT NULL, accuracy REAL, received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS sos_locations_latest ON sos_locations(sos_id, id DESC);`);
db.exec(`CREATE TABLE IF NOT EXISTS rescue_plans (
  id TEXT PRIMARY KEY, sos_id TEXT NOT NULL, created_by TEXT NOT NULL, plan_json TEXT NOT NULL,
  review_status TEXT NOT NULL DEFAULT 'pending', generated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
); CREATE INDEX IF NOT EXISTS rescue_plans_incident ON rescue_plans(sos_id);`);

db.exec(`CREATE TABLE IF NOT EXISTS safety_events (
 id INTEGER PRIMARY KEY, subject TEXT, actor TEXT, action TEXT NOT NULL, note TEXT, at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS safety_preferences (user_id TEXT PRIMARY KEY, contact TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS safety_policy (college TEXT PRIMARY KEY, retention INTEGER, sms INTEGER DEFAULT 0);`);

export async function record(subject, actor, action, note = null) {
  try {
    if (isPostgresConfigured()) {
      await dbRun(
        `DELETE FROM safety_events WHERE id IN (
          SELECT e.id FROM safety_events e
          JOIN users u ON u.id = e.actor
          JOIN safety_policy p ON p.college = lower(trim(u.college_name))
          WHERE p.retention IS NOT NULL AND e.at < NOW() - (p.retention::text || ' days')::interval
        )`,
      );
    } else {
      await dbRun(
        `DELETE FROM safety_events WHERE id IN (SELECT e.id FROM safety_events e JOIN users u ON u.id=e.actor JOIN safety_policy p ON p.college=lower(trim(u.college_name)) WHERE p.retention IS NOT NULL AND e.at < datetime('now','-'||p.retention||' days'))`,
      );
    }
    await dbRun('INSERT INTO safety_events(subject,actor,action,note) VALUES (?,?,?,?)', [
      subject,
      actor,
      action,
      note ?? '',
    ]);
  } catch (err) {
    console.warn('[Tracking] record event warning:', err.message);
  }
}

const campusCache = new Map();

export async function campus(id) {
  if (!id) return '';
  const cached = campusCache.get(id);
  if (cached && cached.expiresAt > Date.now()) return cached.value;
  const row = await dbGet('SELECT lower(trim(college_name)) AS campus FROM users WHERE id=?', [id]);
  const value = row?.campus || '';
  campusCache.set(id, { value, expiresAt: Date.now() + 60000 });
  return value;
}

export async function sameCampus(a, b) {
  if (a === b) return true;
  const [ca, cb] = await Promise.all([campus(a), campus(b)]);
  return ca === cb;
}

const subscribers = new Set();
export async function notifyTracking(sosId) {
  for (const client of subscribers) {
    const user = staffSessions.resolve(client.token);
    if (!user) {
      client.socket.close();
      subscribers.delete(client);
      continue;
    }
    if(user.role==='superadmin'){
      if(await canObserve(user.id,sosId) && client.socket.readyState===WebSocket.OPEN){
        client.socket.send(JSON.stringify({type:'tracking_changed',sosId}));
      }
      continue;
    }
    const assigned =
      user.role === 'qrt' &&
      (await dbGet(
        'SELECT 1 FROM qrt_assignments WHERE emergency_id = ? AND responder_id = ?',
        [sosId, user.id],
      ));
    const alert = await dbGet(
      "SELECT user_id,status FROM sos_alerts WHERE id=? AND status NOT IN ('RESOLVED','CANCELLED')",
      [sosId],
    );
    const hasCollege = alert
      ? await dbGet('SELECT 1 FROM users WHERE id=? AND college_name IS NOT NULL', [alert.user_id])
      : null;
    const officer =
      user.role === 'officer' &&
      alert &&
      (!hasCollege || (await sameCampus(alert.user_id, user.id)));
    const trackingRow = await dbGet(
      'SELECT 1 FROM sos_tracking WHERE sos_id=? AND user_id=?',
      [sosId, user.id],
    );
    if ((officer || assigned || trackingRow) && client.socket.readyState === WebSocket.OPEN) {
      client.socket.send(JSON.stringify({ type: 'tracking_changed', sosId }));
    }
  }
}

export function attachTrackingSocket(server) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 2048 });
  server.on('upgrade', (req, socket, head) => {
    if (req.url !== '/api/tracking/socket') return;
    const origin = req.headers.origin;
    // Require same host in production, or the explicitly configured development origin.
    const allowed = process.env.TRACKING_ORIGIN;
    let sameHost = false;
    try {
      sameHost = new URL(origin).host === req.headers.host;
    } catch {
      /* invalid origin */
    }
    if (!origin || (origin !== allowed && !sameHost)) {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws));
  });
  wss.on('connection', (socket) => {
    let client;
    const timeout = setTimeout(() => socket.close(), 5000);
    socket.on('message', (raw) => {
      if (client) return;
      try {
        const { token } = JSON.parse(raw.toString());
        const user = staffSessions.resolve(token);
        if (!user) {
          socket.close();
          return;
        }
        clearTimeout(timeout);
        client = { socket, token, userId: user.id };
        subscribers.add(client);
        socket.send(JSON.stringify({ type: 'connected' }));
      } catch {
        socket.close();
      }
    });
    socket.on('close', () => {
      clearTimeout(timeout);
      if (client) subscribers.delete(client);
    });
  });
}

export async function stopTracking(sosId, actor) {
  await dbRun('DELETE FROM rescue_plans WHERE sos_id = ?', [sosId]);
  await dbRun('UPDATE sos_tracking SET active = 0 WHERE sos_id = ?', [sosId]);
  await dbRun('DELETE FROM sos_locations WHERE sos_id = ?', [sosId]);
  const alert = await dbGet('SELECT status,user_id FROM sos_alerts WHERE id=?', [sosId]);
  if (alert) {
    const existingEvent = await dbGet(
      'SELECT 1 FROM safety_events WHERE subject=? AND lower(action)=lower(?)',
      [sosId, alert.status],
    );
    if (!existingEvent) await record(sosId, actor || alert.user_id, alert.status);
    if (isPostgresConfigured()) {
      await dbRun(
        "UPDATE sos_alerts SET latitude=NULL, longitude=NULL, location_name='Location hidden', help_origin_lat=NULL, help_origin_lng=NULL, help_origin_location=NULL WHERE id=?",
        [sosId],
      );
    } else {
      await dbRun(
        "UPDATE sos_alerts SET latitude='redacted', longitude='redacted', location_name='Location hidden', help_origin_lat=NULL,help_origin_lng=NULL,help_origin_location=NULL WHERE id=?",
        [sosId],
      );
    }
    await dbRun("UPDATE qrt_assignments SET emergency_json='{}',route_json='{}' WHERE emergency_id=?", [
      sosId,
    ]);
    await dbRun(
      "UPDATE qrt_assignments SET status='resolved',updated_at=CURRENT_TIMESTAMP WHERE emergency_id=? AND status NOT IN ('resolved','rejected')",
      [sosId],
    );
  }
  void notifyTracking(sosId);
}
