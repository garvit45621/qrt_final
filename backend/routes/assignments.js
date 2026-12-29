import express from 'express';
import { randomUUID } from 'node:crypto';
import db from '../db.js';
import { dbAll, dbGet, dbRun } from '../db/adapter.js';
import { authenticateStaff, allowRoles } from '../security/staffAccess.js';
import { demoMode } from '../security/demoData.js';
import { sendGreenApiWhatsApp } from './sos.js';
import { stopTracking, notifyTracking, record, sameCampus, campus } from '../services/sosTracking.js';
import { rescueAccess } from './rescuePlans.js';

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

const formatAssignment = async (row, sos) => {
  const closed =
    ['rejected', 'resolved'].includes(row.status) || ['RESOLVED', 'CANCELLED'].includes(sos?.status);
  const sosStatus = sos?.status || (row.status === 'resolved' ? 'RESOLVED' : null);
  const [latest, events] = await Promise.all([
    !closed && sos
      ? dbGet('SELECT latitude,longitude,accuracy,received_at FROM sos_locations WHERE sos_id=? ORDER BY id DESC LIMIT 1', [row.emergency_id])
      : Promise.resolve(null),
    dbAll(
      "SELECT action,note,at FROM safety_events WHERE subject=? AND action IN ('responder_note','agnes_plan_generated','agnes_plan_accepted','agnes_plan_revised','notify_dispatch','request_backup') ORDER BY id DESC LIMIT 30",
      [row.emergency_id],
    ),
  ]);
  const emergency = JSON.parse(row.emergency_json);
  return {
    ...row,
    sos_status_raw: undefined,
    sos_assigned_unit: undefined,
    sos_acoustic_triage: undefined,
    sos_status: sosStatus,
    sos_resolved: sosStatus === 'RESOLVED',
    acoustic_triage: sos?.acoustic_triage || null,
    emergency: closed
      ? { category: 'Closed assignment', location_name: 'Location hidden' }
      : { ...emergency, ...(latest || {}) },
    responseEvents: events,
    route: closed ? { waypoints: [] } : JSON.parse(row.route_json),
    history: JSON.parse(row.history_json),
    emergency_json: undefined,
    route_json: undefined,
    history_json: undefined,
  };
};

const present = async (row) => {
  const sos = await dbGet('SELECT status, assigned_unit, acoustic_triage FROM sos_alerts WHERE id = ?', [row.emergency_id]);
  return formatAssignment(row, sos);
};

router.get('/responders', allowRoles('officer'), async (req, res) => {
  if (await demoMode(req)) return res.json({ responders: [] });
  for (const [id, p] of positions) if (Date.now() - p.at > 90000) positions.delete(id);
  const staffCampus = await campus(req.staff.id);
  const rows = await dbAll(
    `SELECT u.id, u.name,
            EXISTS(
              SELECT 1 FROM qrt_assignments qa
              WHERE qa.responder_id = u.id AND qa.status NOT IN ('resolved', 'rejected')
            ) AS busy
     FROM users u
     WHERE u.role = 'qrt'
       AND u.disabled = 0
       AND u.registration_pending = 0
       AND u.passkey LIKE 'scrypt:%'
       AND COALESCE(lower(trim(u.college_name)), '') = ?`,
    [staffCampus],
  );
  res.json({
    responders: rows.map((u) => ({
      id: u.id,
      name: u.name,
      position: positions.get(u.id) || DEFAULT_BMSIT_QRT_POSITIONS.get(u.id),
      busy: Boolean(u.busy),
    })),
  });
});

router.get('/', async (req, res) => {
  const isDemo = (await demoMode(req)) ? 1 : 0;
  const staffCampus = await campus(req.staff.id);
  const rows =
    req.staff.role === 'qrt'
      ? await dbAll(
          `SELECT a.*, s.status AS sos_status_raw, s.assigned_unit AS sos_assigned_unit, s.acoustic_triage AS sos_acoustic_triage
           FROM qrt_assignments a
           LEFT JOIN sos_alerts s ON s.id = a.emergency_id
           WHERE a.responder_id = ?
           ORDER BY a.updated_at DESC, a.created_at DESC`,
          [req.staff.id],
        )
      : await dbAll(
          `SELECT a.*, s.status AS sos_status_raw, s.assigned_unit AS sos_assigned_unit, s.acoustic_triage AS sos_acoustic_triage
           FROM qrt_assignments a
           JOIN users u ON u.id = a.assigned_by
           LEFT JOIN sos_alerts s ON s.id = a.emergency_id
           WHERE u.is_demo = ? AND COALESCE(lower(trim(u.college_name)), '') = ?
           ORDER BY a.updated_at DESC, a.created_at DESC`,
          [isDemo, staffCampus],
        );
  const assignments = await Promise.all(
    rows.map((r) =>
      formatAssignment(
        r,
        r.sos_status_raw != null
          ? { status: r.sos_status_raw, assigned_unit: r.sos_assigned_unit, acoustic_triage: r.sos_acoustic_triage }
          : null,
      ),
    ),
  );
  res.json({ assignments });
});

router.post('/', allowRoles('officer'), async (req, res) => {
  const isDemo = await demoMode(req);
  if (isDemo) {
    return res.status(403).json({ error: 'The reference workspace is read-only for emergency dispatch.' });
  }
  const { emergency_id, responder_id } = req.body;
  const responder = await dbGet(
    "SELECT id FROM users WHERE id = ? AND role = 'qrt' AND disabled = 0 AND registration_pending=0 AND passkey LIKE 'scrypt:%'",
    [responder_id || ''],
  );
  if (!responder || !(await sameCampus(responder.id, req.staff.id)))
    return res.status(400).json({ error: 'Choose an authorized responder' });
  const incident =
    (await dbGet('SELECT * FROM sos_alerts WHERE id = ?', [emergency_id || ''])) ||
    (await dbGet('SELECT * FROM incidents WHERE id = ?', [emergency_id || '']));
  const officerCampus = await campus(req.staff.id);
  if (incident?.campus && incident.campus !== officerCampus)
    return res.status(404).json({ error: 'Emergency not found' });
  if (
    incident &&
    (['RESOLVED', 'CANCELLED', 'Resolved'].includes(incident.status) ||
      (incident.user_id && !(await sameCampus(incident.user_id, req.staff.id))))
  )
    return res.status(409).json({ error: 'Emergency unavailable' });
  if (!incident) return res.status(404).json({ error: 'Emergency not found' });
  if (Boolean(incident.demo_only) !== isDemo)
    return res.status(404).json({ error: 'Emergency not found' });
  if (/posh|icc|harass|stalking|sexual/i.test(`${incident.committee || ''} ${incident.category || ''}`))
    return res.status(403).json({ error: 'Confidential cases cannot be dispatched through this workspace' });
  if (
    await dbGet(
      "SELECT id FROM qrt_assignments WHERE emergency_id = ? AND status NOT IN ('rejected', 'resolved')",
      [emergency_id],
    )
  )
    return res.status(409).json({ error: 'This emergency already has an active responder assignment' });
  if (
    await dbGet("SELECT 1 FROM qrt_assignments WHERE responder_id=? AND status NOT IN ('resolved','rejected')", [
      responder_id,
    ])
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
  await dbRun(
    'INSERT INTO qrt_assignments (id, emergency_id, responder_id, assigned_by, emergency_json, route_json, history_json) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [id, emergency_id, responder_id, req.staff.id, JSON.stringify(emergency), JSON.stringify(route), JSON.stringify(history)],
  );
  await dbRun("UPDATE sos_alerts SET assigned_unit = ?, status = 'RESPONDER_ON_THE_WAY' WHERE id = ?", [
    responder_id,
    emergency_id,
  ]);
  await dbRun("UPDATE incidents SET assigned_officer = ?, status = 'Assigned' WHERE id = ?", [
    responder_id,
    emergency_id,
  ]);
  await record(emergency_id, req.staff.id, 'assigned');
  void notifyTracking(emergency_id);
  void sendGreenApiWhatsApp('Suraksha assignment ' + emergency_id + '. Check the authorized dashboard.');
  const created = await dbGet('SELECT * FROM qrt_assignments WHERE id = ?', [id]);
  res.status(201).json({ assignment: await present(created) });
});

const transitions = {
  assigned: ['accepted', 'rejected'],
  accepted: ['en_route'],
  en_route: ['arrived'],
  arrived: ['resolved'],
  rejected: [],
  resolved: [],
};

router.post('/:id/notes', allowRoles('qrt'), async (req, res) => {
  const row = await dbGet('SELECT emergency_id FROM qrt_assignments WHERE id=? AND responder_id=? AND status IN (?,?,?,?)', [req.params.id, req.staff.id, 'assigned','accepted','en_route','arrived']);
  if (!row) return res.status(404).json({ error: 'Active assignment unavailable.' });
  try { await rescueAccess(req.staff, row.emergency_id); }
  catch (error) { return res.status(error.status || 500).json({ error: error.message }); }
  if (typeof req.body.note !== 'string' || !req.body.note.trim() || req.body.note.length > 1000)
    return res.status(400).json({ error: 'Add a response note up to 1000 characters.' });
  await dbRun('INSERT INTO safety_events (subject,actor,action,note) VALUES (?,?,?,?)', [row.emergency_id, req.staff.id, 'responder_note', req.body.note.trim()]);
  void notifyTracking(row.emergency_id);
  res.status(201).json({ success: true });
});

router.post('/:id/dispatch-request', allowRoles('qrt'), async (req, res) => {
  const row = await dbGet('SELECT emergency_id FROM qrt_assignments WHERE id=? AND responder_id=? AND status IN (?,?,?,?)', [req.params.id, req.staff.id, 'assigned', 'accepted', 'en_route', 'arrived']);
  if (!row) return res.status(404).json({ error: 'Active assignment unavailable.' });
  try { await rescueAccess(req.staff, row.emergency_id); }
  catch (error) { return res.status(error.status || 500).json({ error: error.message }); }
  const action = req.body.action;
  if (!['notify_dispatch', 'request_backup', 'medical_assistance', 'police_assistance', 'handover_security'].includes(action)) return res.status(400).json({ error: 'Choose a dispatch action.' });
  const note = typeof req.body.note === 'string' ? req.body.note.trim() : '';
  if (note.length > 500) return res.status(400).json({ error: 'Message must be 500 characters or less.' });
  const defaults = { request_backup: 'Backup requested by assigned responder.', notify_dispatch: 'Dispatch notified by assigned responder.', medical_assistance: 'Medical assistance requested by assigned responder.', police_assistance: 'Police assistance requested by assigned responder.', handover_security: 'Handover to Security requested by assigned responder.' };
  await dbRun('INSERT INTO safety_events (subject,actor,action,note) VALUES (?,?,?,?)', [row.emergency_id, req.staff.id, action, note || defaults[action]]);
  void notifyTracking(row.emergency_id);
  res.status(201).json({ success: true });
});

router.patch('/:id/status', allowRoles('qrt'), async (req, res) => {
  const row = await dbGet('SELECT * FROM qrt_assignments WHERE id = ? AND responder_id = ?', [
    req.params.id,
    req.staff.id,
  ]);
  if (!row) return res.status(404).json({ error: 'Assignment not found' });
  const currentSos = await dbGet('SELECT status FROM sos_alerts WHERE id=?', [row.emergency_id]);
  if (currentSos && ['RESOLVED','CANCELLED'].includes(currentSos.status)) return res.status(409).json({ error: 'This SOS has ended. Refresh your assignments.' });
  const status = req.body.status;
  if (!transitions[row.status]?.includes(status))
    return res.status(409).json({ error: 'Invalid response status transition' });
  const history = [
    ...JSON.parse(row.history_json),
    { status, actor: req.staff.id, at: new Date().toISOString() },
  ];
  const result = await dbRun(
    'UPDATE qrt_assignments SET status = ?, history_json = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status = ?',
    [status, JSON.stringify(history), row.id, row.status],
  );
  if (!result.changes) return res.status(409).json({ error: 'Assignment changed. Refresh and try again.' });
  await record(row.emergency_id, req.staff.id, status);
  if (status === 'rejected') {
    await dbRun("UPDATE sos_alerts SET assigned_unit=NULL,status='ACKNOWLEDGED' WHERE id=?", [row.emergency_id]);
  }
  if (status === 'accepted') {
    await dbRun("UPDATE sos_alerts SET status = 'ACKNOWLEDGED' WHERE id = ? AND status = 'ACTIVE_DISPATCH'", [
      row.emergency_id,
    ]);
  }
  if (status === 'en_route' || status === 'arrived') {
    await dbRun("UPDATE sos_alerts SET status = 'RESPONDER_ON_THE_WAY' WHERE id = ?", [row.emergency_id]);
  }
  if (status === 'resolved') {
    await dbRun("UPDATE sos_alerts SET status = 'RESOLVED' WHERE id = ?", [row.emergency_id]);
    await dbRun("UPDATE incidents SET status = 'Resolved', status_step = 5 WHERE id = ?", [row.emergency_id]);
    void sendGreenApiWhatsApp('Suraksha SOS ' + row.emergency_id + ' resolved.');
    await stopTracking(row.emergency_id, req.staff.id);
  }
  void notifyTracking(row.emergency_id);
  const updated = await dbGet('SELECT * FROM qrt_assignments WHERE id = ?', [row.id]);
  res.json({ assignment: await present(updated) });
});

export default router;
