import { WebSocketServer, WebSocket } from 'ws';
import { staffSessions } from '../security/staffAccess.js';
import db from '../db.js';

db.exec(`CREATE TABLE IF NOT EXISTS sos_tracking (
  sos_id TEXT PRIMARY KEY, user_id TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS sos_locations (
  id INTEGER PRIMARY KEY AUTOINCREMENT, sos_id TEXT NOT NULL, user_id TEXT NOT NULL,
  latitude REAL NOT NULL, longitude REAL NOT NULL, accuracy REAL, received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS sos_locations_latest ON sos_locations(sos_id, id DESC);`);

db.exec(`CREATE TABLE IF NOT EXISTS safety_events (
 id INTEGER PRIMARY KEY, subject TEXT, actor TEXT, action TEXT NOT NULL, note TEXT, at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS safety_preferences (user_id TEXT PRIMARY KEY, contact TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS safety_policy (college TEXT PRIMARY KEY, retention INTEGER, sms INTEGER DEFAULT 0);`);
export function record(subject, actor, action, note = null) {
  db.prepare(
    `DELETE FROM safety_events WHERE id IN (SELECT e.id FROM safety_events e JOIN users u ON u.id=e.actor JOIN safety_policy p ON p.college=lower(trim(u.college_name)) WHERE p.retention IS NOT NULL AND e.at < datetime('now','-'||p.retention||' days'))`,
  ).run();
  db.prepare('INSERT INTO safety_events(subject,actor,action,note) VALUES (?,?,?,?)').run(
    subject,
    actor,
    action,
    note,
  );
}
export function campus(id) {
  return db.prepare('SELECT lower(trim(college_name)) AS campus FROM users WHERE id=?').get(id)?.campus || '';
}
export const sameCampus = (a, b) => campus(a) === campus(b);
const subscribers = new Set();
export function notifyTracking(sosId) {
  for (const client of subscribers) {
    const user = staffSessions.resolve(client.token);
    if (!user) {
      client.socket.close();
      subscribers.delete(client);
      continue;
    }
    const assigned =
      user.role === 'qrt' &&
      db
        .prepare('SELECT 1 FROM qrt_assignments WHERE emergency_id = ? AND responder_id = ?')
        .get(sosId, user.id);
    const alert = db.prepare("SELECT user_id,status FROM sos_alerts WHERE id=? AND status NOT IN ('RESOLVED','CANCELLED')").get(sosId);
    const officer = user.role === 'officer' && alert &&
      (!db.prepare('SELECT 1 FROM users WHERE id=? AND college_name IS NOT NULL').get(alert.user_id) || sameCampus(alert.user_id, user.id));
    if (
      (officer || assigned ||
        db.prepare('SELECT 1 FROM sos_tracking WHERE sos_id=? AND user_id=?').get(sosId, user.id)) &&
      client.socket.readyState === WebSocket.OPEN
    )
      client.socket.send(JSON.stringify({ type: 'tracking_changed', sosId }));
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

export function stopTracking(sosId, actor) {
  db.prepare('UPDATE sos_tracking SET active = 0 WHERE sos_id = ?').run(sosId);
  db.prepare('DELETE FROM sos_locations WHERE sos_id = ?').run(sosId);
  const alert = db.prepare('SELECT status,user_id FROM sos_alerts WHERE id=?').get(sosId);
  if (alert) {
    if (
      !db
        .prepare('SELECT 1 FROM safety_events WHERE subject=? AND lower(action)=lower(?)')
        .get(sosId, alert.status)
    )
      record(sosId, actor || alert.user_id, alert.status);
    // Older databases require non-null REAL columns. SQLite permits an explicit redaction sentinel.
    db.prepare(
      "UPDATE sos_alerts SET latitude='redacted', longitude='redacted', location_name='Location hidden', help_origin_lat=NULL,help_origin_lng=NULL,help_origin_location=NULL WHERE id=?",
    ).run(sosId);
    db.prepare("UPDATE qrt_assignments SET emergency_json='{}',route_json='{}' WHERE emergency_id=?").run(
      sosId,
    );
    db.prepare(
      "UPDATE qrt_assignments SET status='resolved',updated_at=CURRENT_TIMESTAMP WHERE emergency_id=? AND status NOT IN ('resolved','rejected')",
    ).run(sosId);
  }
  notifyTracking(sosId);
}
