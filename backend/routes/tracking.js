import { demoMode } from '../security/demoData.js';
import twilio from 'twilio';
import express from 'express';
import { randomUUID } from 'node:crypto';
import db from '../db.js';
import { authenticateStaff, allowRoles } from '../security/staffAccess.js';
import { notifyTracking, stopTracking, record, sameCampus, campus } from '../services/sosTracking.js';

const router = express.Router();
router.use(authenticateStaff);
const valid = ({ latitude, longitude, accuracy } = {}) =>
  Number.isFinite(latitude) &&
  Math.abs(latitude) <= 90 &&
  Number.isFinite(longitude) &&
  Math.abs(longitude) <= 180 &&
  (accuracy == null || (Number.isFinite(accuracy) && accuracy >= 0));
const active = (id) =>
  db
    .prepare(
      "SELECT t.*, s.user_name, s.status FROM sos_tracking t JOIN sos_alerts s ON s.id = t.sos_id WHERE t.sos_id = ? AND t.active = 1 AND s.status IN ('ACTIVE_DISPATCH', 'ACKNOWLEDGED', 'RESPONDER_ON_THE_WAY')",
    )
    .get(id);
const addLocation = (id, userId, p) => {
  db.prepare(
    'INSERT INTO sos_locations (sos_id, user_id, latitude, longitude, accuracy) VALUES (?, ?, ?, ?, ?)',
  ).run(id, userId, p.latitude, p.longitude, p.accuracy ?? null);
  db.prepare('UPDATE sos_alerts SET latitude = ?, longitude = ? WHERE id = ?').run(
    p.latitude,
    p.longitude,
    id,
  );
};
const owner = (req, res, next) => {
  const row = active(req.params.id);
  if (!row || row.user_id !== req.staff.id)
    return res.status(404).json({ error: 'Active sharing session not found' });
  next();
};
const responder = (req, res, next) => {
  const row =
    active(req.params.id) ||
    db
      .prepare(
        "SELECT id AS sos_id,user_id,user_name,status,latitude,longitude,created_at FROM sos_alerts WHERE id=? AND demo_only=0 AND status NOT IN ('RESOLVED','CANCELLED') AND NOT EXISTS(SELECT 1 FROM sos_tracking WHERE sos_id=sos_alerts.id)",
      )
      .get(req.params.id);
  const assignment = db
    .prepare(
      "SELECT 1 FROM qrt_assignments WHERE emergency_id = ? AND responder_id = ? AND status IN ('assigned','accepted','en_route','arrived')",
    )
    .get(req.params.id, req.staff.id);
  if (
    !row ||
    !(
      (row.created_at === undefined && row.user_id === req.staff.id) ||
      (req.staff.role === 'qrt' && assignment) ||
      (req.staff.role === 'officer' && sameCampus(row.user_id, req.staff.id) && !demoMode(req))
    )
  )
    return res.status(404).json({ error: 'Active assigned SOS not found' });
  req.tracking = row;
  next();
};
router.get('/mine', (req, res) => {
  const row = db
    .prepare(
      "SELECT t.sos_id FROM sos_tracking t JOIN sos_alerts s ON s.id = t.sos_id WHERE t.user_id = ? AND t.active = 1 AND s.status IN ('ACTIVE_DISPATCH', 'ACKNOWLEDGED', 'RESPONDER_ON_THE_WAY')",
    )
    .get(req.staff.id);
  const last =
    row ||
    db
      .prepare('SELECT sos_id FROM sos_tracking WHERE user_id=? ORDER BY rowid DESC LIMIT 1')
      .get(req.staff.id);
  const events = last
    ? db
        .prepare("SELECT action,at FROM safety_events WHERE subject=? AND action!='note' ORDER BY id")
        .all(last.sos_id)
    : [];
  res.json({ sosId: row?.sos_id || null, events });
});
// Explicit user consent is required by the sharing UI before calling this endpoint.
router.post('/start', (req, res) => {
  if (demoMode(req)) return res.status(403).json({ error: 'Demo dispatch is disabled' });
  if (req.body.consent !== true || !valid(req.body))
    return res.status(400).json({ error: 'Consent and valid GPS coordinates are required' });
  if (db.prepare('SELECT 1 FROM sos_tracking WHERE user_id = ? AND active = 1').get(req.staff.id))
    return res.status(409).json({ error: 'An active sharing session already exists' });
  const id = `SOS-${randomUUID()}`;
  db.transaction(() => {
    db.prepare(
      "INSERT INTO sos_alerts (id, user_id, user_name, latitude, longitude, location_name, status) VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE_DISPATCH')",
    ).run(id, req.staff.id, req.staff.name, req.body.latitude, req.body.longitude, 'Shared GPS location');
    db.prepare('INSERT INTO sos_tracking (sos_id, user_id) VALUES (?, ?)').run(id, req.staff.id);
    addLocation(id, req.staff.id, req.body);
    record(id, req.staff.id, 'triggered');
  })();
  const env = process.env;
  if (
    db.prepare('SELECT sms FROM safety_policy WHERE college=?').get(campus(req.staff.id))?.sms &&
    env.TWILIO_ACCOUNT_SID &&
    env.TWILIO_AUTH_TOKEN &&
    env.TWILIO_PHONE_NUMBER &&
    env.EMERGENCY_RECIPIENT_PHONE
  ) {
    void Promise.resolve()
      .then(() =>
        twilio(env.TWILIO_ACCOUNT_SID, env.TWILIO_AUTH_TOKEN).messages.create({
          from: env.TWILIO_PHONE_NUMBER,
          to: env.EMERGENCY_RECIPIENT_PHONE,
          body: 'Suraksha SOS ' + id + '. Open the security dashboard for details.',
        }),
      )
      .catch(() => record(id, req.staff.id, 'SMS failed'));
  }
  notifyTracking(id);
  res.status(201).json({ sosId: id });
});
router.post('/:id/location', owner, (req, res) => {
  if (!valid(req.body)) return res.status(400).json({ error: 'Invalid GPS coordinates' });
  db.transaction(() => addLocation(req.params.id, req.staff.id, req.body))();
  notifyTracking(req.params.id);
  res.json({ success: true });
});
router.post('/:id/stop', owner, (req, res) => {
  db.transaction(() => {
    db.prepare("UPDATE sos_alerts SET status = 'CANCELLED' WHERE id = ?").run(req.params.id);
    stopTracking(req.params.id);
  })();
  res.json({ success: true });
});
router.get('/:id/latest', responder, (req, res) => {
  const location = db
    .prepare(
      'SELECT latitude, longitude, accuracy, received_at FROM sos_locations WHERE sos_id = ? ORDER BY id DESC LIMIT 1',
    )
    .get(req.params.id);
  if (req.tracking.created_at) {
    const { user_id, user_name, status, latitude, longitude, created_at } = req.tracking;
    return res.json({
      userId: user_id,
      name: user_name,
      sosId: req.params.id,
      emergencyStatus: status,
      snapshot: true,
      location: { latitude, longitude, received_at: created_at },
    });
  }
  const contact = db
    .prepare('SELECT contact FROM safety_preferences WHERE user_id=?')
    .get(req.tracking.user_id)?.contact;
  res.json({
    contact,
    userId: req.tracking.user_id,
    sosId: req.params.id,
    name: req.tracking.user_name,
    emergencyStatus: req.tracking.status,
    location,
  });
});
router.get('/:id/history', responder, (req, res) => {
  res.json({
    locations: db
      .prepare(
        'SELECT latitude, longitude, accuracy, received_at FROM sos_locations WHERE sos_id = ? ORDER BY id DESC LIMIT 1000',
      )
      .all(req.params.id),
  });
});
router.get('/preferences', (req, res) =>
  res.json(
    db.prepare('SELECT contact FROM safety_preferences WHERE user_id=?').get(req.staff.id) || { contact: '' },
  ),
);
router.put('/preferences', (req, res) => {
  const contact = req.body.contact;
  if (typeof contact !== 'string' || contact.length > 150)
    return res.status(400).json({ error: 'Enter a contact up to 150 characters.' });
  db.prepare('INSERT OR REPLACE INTO safety_preferences VALUES (?,?)').run(req.staff.id, contact.trim());
  res.json({ success: true });
});
export default router;
