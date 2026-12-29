import { demoMode } from '../security/demoData.js';
import twilio from 'twilio';
import express from 'express';
import { randomUUID } from 'node:crypto';
import { dbAll, dbGet, dbRun, dbTransaction } from '../db/adapter.js';
import { isPostgresConfigured } from '../db/postgres.js';
import { authenticateStaff } from '../security/staffAccess.js';
import { sendUnlimitedWhatsApp } from '../services/whatsappBaileysService.js';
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
  dbGet(
    "SELECT t.*, s.user_name, s.status FROM sos_tracking t JOIN sos_alerts s ON s.id = t.sos_id WHERE t.sos_id = ? AND t.active = 1 AND s.status IN ('ACTIVE_DISPATCH', 'ACKNOWLEDGED', 'RESPONDER_ON_THE_WAY')",
    [id],
  );

const addLocation = async (runner, id, userId, p) => {
  await runner.run(
    'INSERT INTO sos_locations (sos_id, user_id, latitude, longitude, accuracy) VALUES (?, ?, ?, ?, ?)',
    [id, userId, p.latitude, p.longitude, p.accuracy ?? null],
  );
  await runner.run('UPDATE sos_alerts SET latitude = ?, longitude = ? WHERE id = ?', [
    p.latitude,
    p.longitude,
    id,
  ]);
};

const owner = async (req, res, next) => {
  const row = await active(req.params.id);
  if (!row || row.user_id !== req.staff.id)
    return res.status(404).json({ error: 'Active sharing session not found' });
  next();
};

const responder = async (req, res, next) => {
  const row =
    (await active(req.params.id)) ||
    (await dbGet(
      "SELECT id AS sos_id,user_id,user_name,status,latitude,longitude,created_at FROM sos_alerts WHERE id=? AND demo_only=0 AND status NOT IN ('RESOLVED','CANCELLED') AND NOT EXISTS(SELECT 1 FROM sos_tracking WHERE sos_id=sos_alerts.id)",
      [req.params.id],
    ));
  const assignment = await dbGet(
    "SELECT 1 FROM qrt_assignments WHERE emergency_id = ? AND responder_id = ? AND status IN ('assigned','accepted','en_route','arrived')",
    [req.params.id, req.staff.id],
  );
  const allowedOfficer =
    req.staff.role === 'officer' &&
    row &&
    (await sameCampus(row.user_id, req.staff.id)) &&
    !(await demoMode(req));
  if (
    !row ||
    !(
      (row.created_at === undefined && row.user_id === req.staff.id) ||
      (req.staff.role === 'qrt' && assignment) ||
      allowedOfficer
    )
  )
    return res.status(404).json({ error: 'Active assigned SOS not found' });
  req.tracking = row;
  next();
};

router.get('/mine', async (req, res) => {
  const row = await dbGet(
    "SELECT t.sos_id FROM sos_tracking t JOIN sos_alerts s ON s.id = t.sos_id WHERE t.user_id = ? AND t.active = 1 AND s.status IN ('ACTIVE_DISPATCH', 'ACKNOWLEDGED', 'RESPONDER_ON_THE_WAY')",
    [req.staff.id],
  );
  const last =
    row ||
    (await dbGet(
      isPostgresConfigured()
        ? 'SELECT sos_id FROM sos_tracking WHERE user_id=? ORDER BY started_at DESC LIMIT 1'
        : 'SELECT sos_id FROM sos_tracking WHERE user_id=? ORDER BY rowid DESC LIMIT 1',
      [req.staff.id],
    ));
  const events = last
    ? await dbAll("SELECT action,at FROM safety_events WHERE subject=? AND action!='note' ORDER BY id", [last.sos_id])
    : [];
  res.json({ sosId: row?.sos_id || null, events });
});

// Explicit user consent is required by the sharing UI before calling this endpoint.
router.post('/start', async (req, res) => {
  if (await demoMode(req)) return res.status(403).json({ error: 'Demo dispatch is disabled' });
  if (req.body.consent !== true || !valid(req.body))
    return res.status(400).json({ error: 'Consent and valid GPS coordinates are required' });
  if (await dbGet('SELECT 1 FROM sos_tracking WHERE user_id = ? AND active = 1', [req.staff.id]))
    return res.status(409).json({ error: 'An active sharing session already exists' });
  const id = `SOS-${randomUUID()}`;
  await dbTransaction(async (tx) => {
    await tx.run(
      "INSERT INTO sos_alerts (id, user_id, user_name, latitude, longitude, location_name, status) VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE_DISPATCH')",
      [id, req.staff.id, req.staff.name, req.body.latitude, req.body.longitude, 'Shared GPS location'],
    );
    await tx.run('INSERT INTO sos_tracking (sos_id, user_id) VALUES (?, ?)', [id, req.staff.id]);
    await addLocation(tx, id, req.staff.id, req.body);
  });
  await record(id, req.staff.id, 'triggered');
  const env = process.env;
  const policy = await dbGet('SELECT sms FROM safety_policy WHERE college=?', [await campus(req.staff.id)]);
  if (policy?.sms && env.EMERGENCY_RECIPIENT_PHONE) {
    const msg = 'Suraksha SOS ' + id + '. Open the security dashboard for details.';
    if (env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_PHONE_NUMBER) {
      void Promise.resolve()
        .then(() =>
          twilio(env.TWILIO_ACCOUNT_SID, env.TWILIO_AUTH_TOKEN).messages.create({
            from: env.TWILIO_PHONE_NUMBER,
            to: env.EMERGENCY_RECIPIENT_PHONE,
            body: msg,
          }),
        )
        .catch(() => record(id, req.staff.id, 'SMS failed'));
    } else if (env.GREENAPI_ID_INSTANCE && env.GREENAPI_API_TOKEN_INSTANCE) {
      void sendUnlimitedWhatsApp(env.EMERGENCY_RECIPIENT_PHONE, msg).catch(() =>
        record(id, req.staff.id, 'Alert failed'),
      );
    }
  }
  void notifyTracking(id);
  res.status(201).json({ sosId: id });
});

router.post('/:id/location', owner, async (req, res) => {
  if (!valid(req.body)) return res.status(400).json({ error: 'Invalid GPS coordinates' });
  await dbTransaction(async (tx) => {
    await addLocation(tx, req.params.id, req.staff.id, req.body);
  });
  void notifyTracking(req.params.id);
  res.json({ success: true });
});

router.post('/:id/stop', owner, async (req, res) => {
  await dbRun("UPDATE sos_alerts SET status = 'CANCELLED' WHERE id = ?", [req.params.id]);
  await stopTracking(req.params.id);
  res.json({ success: true });
});

router.get('/:id/latest', responder, async (req, res) => {
  const location = await dbGet(
    'SELECT latitude, longitude, accuracy, received_at FROM sos_locations WHERE sos_id = ? ORDER BY id DESC LIMIT 1',
    [req.params.id],
  );
  if (req.tracking.created_at) {
    const { user_id, user_name, status, latitude, longitude, created_at } = req.tracking;
    return res.json({
      userId: user_id,
      name: user_name,
      sosId: req.params.id,
      emergencyStatus: status,
      snapshot: !location,
      location: location || (Number.isFinite(latitude) && Number.isFinite(longitude) ? { latitude, longitude, accuracy: null, received_at: created_at } : null),
    });
  }
  const pref = await dbGet('SELECT contact FROM safety_preferences WHERE user_id=?', [req.tracking.user_id]);
  res.json({
    contact: pref?.contact,
    userId: req.tracking.user_id,
    sosId: req.params.id,
    name: req.tracking.user_name,
    emergencyStatus: req.tracking.status,
    location,
  });
});

router.get('/:id/history', responder, async (req, res) => {
  const locations = await dbAll(
    'SELECT latitude, longitude, accuracy, received_at FROM sos_locations WHERE sos_id = ? ORDER BY id DESC LIMIT 1000',
    [req.params.id],
  );
  res.json({ locations });
});

router.get('/preferences', async (req, res) => {
  const row = await dbGet('SELECT contact FROM safety_preferences WHERE user_id=?', [req.staff.id]);
  res.json(row || { contact: '' });
});

router.put('/preferences', async (req, res) => {
  const contact = req.body.contact;
  if (typeof contact !== 'string' || contact.length > 150)
    return res.status(400).json({ error: 'Enter a contact up to 150 characters.' });
  await dbRun(
    'INSERT INTO safety_preferences (user_id, contact) VALUES (?, ?) ON CONFLICT (user_id) DO UPDATE SET contact = excluded.contact',
    [req.staff.id, contact.trim()],
  );
  res.json({ success: true });
});

export default router;
