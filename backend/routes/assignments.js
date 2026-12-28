import express from 'express';
import { randomUUID } from 'node:crypto';
import db from '../db.js';
import { authenticateStaff, allowRoles } from '../security/staffAccess.js';
import { demoMode } from '../security/demoData.js';
import { sendGreenApiWhatsApp } from './sos.js';
import { isPostgresConfigured, queryPg } from '../db/postgres.js';
import { stopTracking, notifyTracking, record, sameCampus, campus } from '../services/sosTracking.js';

db.exec(`CREATE TABLE IF NOT EXISTS qrt_assignments (
  id TEXT PRIMARY KEY, emergency_id TEXT NOT NULL, responder_id TEXT NOT NULL,
  assigned_by TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'assigned',
  emergency_json TEXT NOT NULL, route_json TEXT NOT NULL, history_json TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP
)`);
const router = express.Router();
router.use(authenticateStaff, allowRoles('officer', 'qrt'));
const DEFAULT_BMSIT_QRT_POSITIONS = new Map([
  ['QRT-UNIT-01', { latitude: 13.1318, longitude: 77.5662 }],
  ['QRT-UNIT-02', { latitude: 13.1346, longitude: 77.5682 }],
  ['QRT-UNIT-03', { latitude: 13.1335, longitude: 77.5674 }],
  ['QRT-UNIT-04', { latitude: 13.1352, longitude: 77.5691 }],
  ['QRT-UNIT-05', { latitude: 13.1324, longitude: 77.5688 }],
  ['QRT-UNIT-06', { latitude: 13.1329, longitude: 77.5659 }],
  ['QRT-UNIT-07', { latitude: 13.1341, longitude: 77.5665 }],
  ['QRT-UNIT-08', { latitude: 13.1358, longitude: 77.5677 }],
]);
const positions = new Map();
router.put('/position', allowRoles('qrt'), (req, res) => {
  const { latitude, longitude, consent } = req.body;
  if (!consent) positions.delete(req.staff.id);
  else if (
    consent === true &&
    Number.isFinite(latitude) &&
    Math.abs(latitude) <= 90 &&
    Number.isFinite(longitude) &&
    Math.abs(longitude) <= 180
  )
    positions.set(req.staff.id, { latitude, longitude, at: Date.now() });
  else return res.status(400).json({ error: 'Invalid coordinates' });
  res.json({ success: true });
});
const present = (row) => {
  const sos = db.prepare('SELECT status, assigned_unit, acoustic_triage FROM sos_alerts WHERE id = ?').get(row.emergency_id);
  const closed =
    ['rejected', 'resolved'].includes(row.status) || ['RESOLVED', 'CANCELLED'].includes(sos?.status);
  const sosStatus = sos?.status || (row.status === 'resolved' ? 'RESOLVED' : null);
  return {
    ...row,
    sos_status: sosStatus,
    sos_resolved: sosStatus === 'RESOLVED',
    acoustic_triage: sos?.acoustic_triage || null,
    emergency: closed
      ? { category: 'Closed assignment', location_name: 'Location hidden' }
      : JSON.parse(row.emergency_json),
    route: closed ? { waypoints: [] } : JSON.parse(row.route_json),
    history: JSON.parse(row.history_json),
    emergency_json: undefined,
    route_json: undefined,
    history_json: undefined,
  };
};
router.get('/responders', allowRoles('officer'), (req, res) => {
  if (demoMode(req)) return res.json({ responders: [] });
  for (const [id, p] of positions) if (Date.now() - p.at > 90000) positions.delete(id);
  res.json({
    responders: db
      .prepare(
        "SELECT id, name FROM users WHERE role = 'qrt' AND disabled = 0 AND registration_pending=0 AND passkey LIKE 'scrypt:%'",
      )
      .all()
      .filter((u) => sameCampus(u.id, req.staff.id))
      .map((u) => ({
        ...u,
        position: positions.get(u.id) || DEFAULT_BMSIT_QRT_POSITIONS.get(u.id),
        busy: !!db
          .prepare(
            "SELECT 1 FROM qrt_assignments WHERE responder_id=? AND status NOT IN ('resolved','rejected')",
          )
          .get(u.id),
      })),
  });
});
router.get('/', (req, res) => {
  const rows =
    req.staff.role === 'qrt'
      ? db
          .prepare(
            'SELECT * FROM qrt_assignments WHERE responder_id = ? ORDER BY updated_at DESC, created_at DESC',
          )
          .all(req.staff.id)
      : db
          .prepare(
            'SELECT a.* FROM qrt_assignments a JOIN users u ON u.id = a.assigned_by WHERE u.is_demo = ? ORDER BY a.updated_at DESC, a.created_at DESC',
          )
          .all(demoMode(req) ? 1 : 0);
  res.json({
    assignments: rows
      .filter((r) => req.staff.role === 'qrt' || sameCampus(r.assigned_by, req.staff.id))
      .map(present),
  });
});
router.post('/', allowRoles('officer'), (req, res) => {
  if (demoMode(req))
    return res.status(403).json({ error: 'The reference workspace is read-only for emergency dispatch.' });
  const { emergency_id, responder_id } = req.body;
  const responder = db
    .prepare(
      "SELECT id FROM users WHERE id = ? AND role = 'qrt' AND disabled = 0 AND registration_pending=0 AND passkey LIKE 'scrypt:%'",
    )
    .get(responder_id || '');
  if (!responder || !sameCampus(responder.id, req.staff.id))
    return res.status(400).json({ error: 'Choose an authorized responder' });
  const incident =
    db.prepare('SELECT * FROM sos_alerts WHERE id = ?').get(emergency_id || '') ||
    db.prepare('SELECT * FROM incidents WHERE id = ?').get(emergency_id || '');
  if (incident?.campus && incident.campus !== campus(req.staff.id))
    return res.status(404).json({ error: 'Emergency not found' });
  if (
    incident &&
    (['RESOLVED', 'CANCELLED', 'Resolved'].includes(incident.status) ||
      (incident.user_id && !sameCampus(incident.user_id, req.staff.id)))
  )
    return res.status(409).json({ error: 'Emergency unavailable' });
  if (!incident) return res.status(404).json({ error: 'Emergency not found' });
  if (Boolean(incident.demo_only) !== demoMode(req))
    return res.status(404).json({ error: 'Emergency not found' });
  if (/posh|icc|harass|stalking|sexual/i.test(`${incident.committee || ''} ${incident.category || ''}`))
    return res.status(403).json({ error: 'Confidential cases cannot be dispatched through this workspace' });
  if (
    db
      .prepare(
        "SELECT id FROM qrt_assignments WHERE emergency_id = ? AND status NOT IN ('rejected', 'resolved')",
      )
      .get(emergency_id)
  )
    return res.status(409).json({ error: 'This emergency already has an active responder assignment' });
  if (
    db
      .prepare("SELECT 1 FROM qrt_assignments WHERE responder_id=? AND status NOT IN ('resolved','rejected')")
      .get(responder_id)
  )
    return res.status(409).json({ error: 'Responder already assigned' });
  const emergency = {
    id: incident.id,
    location_name: incident.location_name || incident.location,
    latitude: incident.latitude,
    longitude: incident.longitude,
    category: incident.category || 'SOS',
    user_name: incident.user_name || null,
    user_id: incident.user_id || null,
    help_origin_location: incident.help_origin_location || null,
    transit_distance: incident.transit_distance || null,
  };
  const route = {
    waypoints: [{ step: 1, name: emergency.location_name, action: 'Confirm the location with dispatch.' }],
  };
  const id = randomUUID();
  const history = [{ status: 'assigned', actor: req.staff.id, at: new Date().toISOString() }];
  db.prepare(
    'INSERT INTO qrt_assignments (id, emergency_id, responder_id, assigned_by, emergency_json, route_json, history_json) VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).run(
    id,
    emergency_id,
    responder_id,
    req.staff.id,
    JSON.stringify(emergency),
    JSON.stringify(route),
    JSON.stringify(history),
  );
  db.prepare("UPDATE sos_alerts SET assigned_unit = ?, status = 'RESPONDER_ON_THE_WAY' WHERE id = ?").run(
    responder_id,
    emergency_id,
  );
  if (isPostgresConfigured()) {
    void queryPg(
      'INSERT INTO qrt_assignments (id, emergency_id, responder_id, assigned_by, emergency_json, route_json, history_json) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING',
      [id, emergency_id, responder_id, req.staff.id, JSON.stringify(emergency), JSON.stringify(route), JSON.stringify(history)]
    ).catch(() => {});
    void queryPg("UPDATE sos_alerts SET assigned_unit = ?, status = 'RESPONDER_ON_THE_WAY' WHERE id = ?", [responder_id, emergency_id]).catch(() => {});
  }
  db.prepare("UPDATE incidents SET assigned_officer = ?, status = 'Assigned' WHERE id = ?").run(
    responder_id,
    emergency_id,
  );
  record(emergency_id, req.staff.id, 'assigned');
  notifyTracking(emergency_id);
  void sendGreenApiWhatsApp('Suraksha assignment ' + emergency_id + '. Check the authorized dashboard.');
  res
    .status(201)
    .json({ assignment: present(db.prepare('SELECT * FROM qrt_assignments WHERE id = ?').get(id)) });
});
const transitions = {
  assigned: ['accepted', 'rejected'],
  accepted: ['en_route'],
  en_route: ['arrived'],
  arrived: ['resolved'],
  rejected: [],
  resolved: [],
};
router.patch('/:id/status', allowRoles('qrt'), (req, res) => {
  const row = db
    .prepare('SELECT * FROM qrt_assignments WHERE id = ? AND responder_id = ?')
    .get(req.params.id, req.staff.id);
  if (!row) return res.status(404).json({ error: 'Assignment not found' });
  const status = req.body.status;
  if (!transitions[row.status]?.includes(status))
    return res.status(409).json({ error: 'Invalid response status transition' });
  const history = [
    ...JSON.parse(row.history_json),
    { status, actor: req.staff.id, at: new Date().toISOString() },
  ];
  const result = db
    .prepare(
      'UPDATE qrt_assignments SET status = ?, history_json = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status = ?',
    )
    .run(status, JSON.stringify(history), row.id, row.status);
  if (!result.changes) return res.status(409).json({ error: 'Assignment changed. Refresh and try again.' });
  record(row.emergency_id, req.staff.id, status);
  if (status === 'rejected')
    db.prepare("UPDATE sos_alerts SET assigned_unit=NULL,status='ACKNOWLEDGED' WHERE id=?").run(
      row.emergency_id,
    );
  if (status === 'accepted') {
    db.prepare(
      "UPDATE sos_alerts SET status = 'ACKNOWLEDGED' WHERE id = ? AND status = 'ACTIVE_DISPATCH'",
    ).run(row.emergency_id);
  }
  if (status === 'en_route' || status === 'arrived') {
    db.prepare("UPDATE sos_alerts SET status = 'RESPONDER_ON_THE_WAY' WHERE id = ?").run(row.emergency_id);
  }
  if (status === 'resolved') {
    db.prepare("UPDATE sos_alerts SET status = 'RESOLVED' WHERE id = ?").run(row.emergency_id);
    db.prepare("UPDATE incidents SET status = 'Resolved', status_step = 5 WHERE id = ?").run(
      row.emergency_id,
    );

    void sendGreenApiWhatsApp('Suraksha SOS ' + row.emergency_id + ' resolved.');
    stopTracking(row.emergency_id, req.staff.id);
  }
  notifyTracking(row.emergency_id);
  res.json({ assignment: present(db.prepare('SELECT * FROM qrt_assignments WHERE id = ?').get(row.id)) });
});
export default router;
