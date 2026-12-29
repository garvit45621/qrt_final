import { campus, record } from '../services/sosTracking.js';
import { randomUUID } from 'node:crypto';
import { staffSessions, authenticateStaff, allowRoles } from '../security/staffAccess.js';
import express from 'express';
import { dbAll, dbGet, dbRun } from '../db/adapter.js';
import { demoMode } from '../security/demoData.js';

const router = express.Router();

router.get('/', authenticateStaff, allowRoles('officer', 'admin'), async (req, res) => {
  try {
    const isDemo = (await demoMode(req)) ? 1 : 0;
    const staffCampus = await campus(req.staff.id);
    const rawIncidents = await dbAll(
      'SELECT * FROM incidents WHERE demo_only = ? AND (campus IS NULL OR campus=?) ORDER BY created_at DESC',
      [isDemo, staffCampus],
    );
    const visible = rawIncidents.filter((inc) => {
      const confidential = /posh|icc|harass|stalking|sexual/i.test(`${inc.category} ${inc.committee}`);
      if (confidential) return false;
      return req.staff.role === 'officer' || /infrastructure|dark spot|lighting|hazard/i.test(inc.category);
    });
    const incidents = visible.map((inc) => ({
      ...inc,
      reporter: undefined,
      timeline: JSON.parse(inc.timeline || '[]'),
    }));
    return res.json({ success: true, incidents });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

router.delete('/anonymous', authenticateStaff, allowRoles('superadmin'), async (req, res) => {
  try {
    const isDemo = (await demoMode(req)) ? 1 : 0;
    const staffCampus = await campus(req.staff.id);
    const rawIncidents = await dbAll(
      'SELECT id, category, committee FROM incidents WHERE demo_only = ? AND (campus IS NULL OR campus=?)',
      [isDemo, staffCampus],
    );
    const clearableIds = rawIncidents
      .filter((inc) => !/posh|icc|harass|stalking|sexual/i.test(`${inc.category} ${inc.committee}`))
      .map((inc) => inc.id);

    if (clearableIds.length > 0) {
      const placeholders = clearableIds.map(() => '?').join(',');
      await dbRun(`DELETE FROM incidents WHERE id IN (${placeholders})`, clearableIds);
    }
    await record('incidents_cleared', req.staff.id, null, { count: clearableIds.length });
    return res.json({ success: true, cleared: clearableIds.length });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

router.delete('/anonymous/:id', authenticateStaff, allowRoles('superadmin'), async (req, res) => {
  try {
    const isDemo = (await demoMode(req)) ? 1 : 0;
    const staffCampus = await campus(req.staff.id);
    const inc = await dbGet(
      'SELECT id, category, committee FROM incidents WHERE id = ? AND demo_only = ? AND (campus IS NULL OR campus=?)',
      [req.params.id, isDemo, staffCampus],
    );
    if (!inc || /posh|icc|harass|stalking|sexual/i.test(`${inc.category} ${inc.committee}`)) {
      return res.status(404).json({ error: 'Incident report not found.' });
    }
    await dbRun('DELETE FROM incidents WHERE id = ?', [inc.id]);
    await record('incident_cleared', req.staff.id, inc.id);
    return res.json({ success: true, cleared: 1 });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

router.get('/anonymous', authenticateStaff, allowRoles('superadmin'), async (req, res) => {
  try {
    const isDemo = (await demoMode(req)) ? 1 : 0;
    const staffCampus = await campus(req.staff.id);
    const rawIncidents = await dbAll(
      'SELECT * FROM incidents WHERE demo_only = ? AND (campus IS NULL OR campus=?) ORDER BY created_at DESC',
      [isDemo, staffCampus],
    );
    const visible = rawIncidents.filter(
      (inc) => !/posh|icc|harass|stalking|sexual/i.test(`${inc.category} ${inc.committee}`),
    );
    const incidents = visible.map((inc) => ({
      ...inc,
      is_anonymous: !inc.reporter,
      reporter: undefined,
      timeline: JSON.parse(inc.timeline || '[]'),
    }));
    return res.json({ success: true, incidents });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

router.delete('/anonymous', authenticateStaff, allowRoles('superadmin'), async (req, res) => {
  try {
    const isDemo = (await demoMode(req)) ? 1 : 0;
    const staffCampus = await campus(req.staff.id);
    const rawIncidents = await dbAll(
      'SELECT id, category, committee FROM incidents WHERE demo_only = ? AND (campus IS NULL OR campus=?)',
      [isDemo, staffCampus],
    );
    const clearableIds = rawIncidents
      .filter((inc) => !/posh|icc|harass|stalking|sexual/i.test(`${inc.category} ${inc.committee}`))
      .map((inc) => inc.id);

    if (clearableIds.length > 0) {
      const placeholders = clearableIds.map(() => '?').join(',');
      await dbRun(`DELETE FROM incidents WHERE id IN (${placeholders})`, clearableIds);
    }
    await record('incidents_cleared', req.staff.id, null, { count: clearableIds.length });
    return res.json({ success: true, cleared: clearableIds.length });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

router.delete('/anonymous/:id', authenticateStaff, allowRoles('superadmin'), async (req, res) => {
  try {
    const isDemo = (await demoMode(req)) ? 1 : 0;
    const staffCampus = await campus(req.staff.id);
    const inc = await dbGet(
      'SELECT id, category, committee FROM incidents WHERE id = ? AND demo_only = ? AND (campus IS NULL OR campus=?)',
      [req.params.id, isDemo, staffCampus],
    );
    if (!inc || /posh|icc|harass|stalking|sexual/i.test(`${inc.category} ${inc.committee}`)) {
      return res.status(404).json({ error: 'Incident report not found.' });
    }
    await dbRun('DELETE FROM incidents WHERE id = ?', [inc.id]);
    await record('incident_cleared', req.staff.id, inc.id);
    return res.json({ success: true, cleared: 1 });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

router.get('/mine', authenticateStaff, async (req, res) => {
  const reports = await dbAll(
    'SELECT id,category,status,created_at FROM incidents WHERE reporter=? ORDER BY created_at DESC',
    [req.staff.id],
  );
  for (const report of reports) {
    report.events = await dbAll('SELECT action,at FROM safety_events WHERE subject=? ORDER BY id', [report.id]);
  }
  res.json({ reports });
});

router.patch('/:id/status', authenticateStaff, allowRoles('officer'), async (req, res) => {
  const { status } = req.body;
  if (!['Under Review', 'In Investigation', 'Escalated', 'Resolved'].includes(status))
    return res.status(400).json({ error: 'Invalid status' });
  const isDemo = (await demoMode(req)) ? 1 : 0;
  const staffCampus = await campus(req.staff.id);
  const row = await dbGet(
    'SELECT * FROM incidents WHERE id=? AND demo_only=? AND (campus IS NULL OR campus=?)',
    [req.params.id, isDemo, staffCampus],
  );
  if (!row || /posh|icc|harass|stalking|sexual/i.test(row.category + ' ' + row.committee))
    return res.status(404).json({ error: 'Report unavailable' });
  const activeAssignment = await dbGet(
    "SELECT 1 FROM qrt_assignments WHERE emergency_id=? AND status NOT IN ('resolved','rejected')",
    [row.id],
  );
  if (row.status === 'Resolved' || activeAssignment)
    return res
      .status(409)
      .json({ error: 'Closed or assigned. Use the responder workflow for assigned reports.' });
  await dbRun('UPDATE incidents SET status=? WHERE id=?', [status, row.id]);
  await record(row.id, req.staff.id, status);
  res.json({ success: true });
});

router.post('/', async (req, res) => {
  const { category, location, description, anonymous } = req.body;
  if (
    typeof category !== 'string' ||
    !category.trim() ||
    typeof description !== 'string' ||
    !description.trim() ||
    description.length > 10000
  )
    return res
      .status(400)
      .json({ error: 'A category and description (up to 10000 characters) are required' });

  const id = `CASE-${randomUUID()}`;
  const date_reported = new Date().toLocaleDateString('en-US', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
  });
  const status = 'In Investigation';
  const status_step = 1;
  const sla_remaining = '24h 00m';
  const assigned_officer = 'Unassigned';
  const committee =
    category.includes('POSH') || category.includes('Harassment')
      ? 'ICC / POSH Statutory Committee'
      : 'Campus Safety & Transport Infra Committee';

  const timeline = [
    { title: 'Report Submitted', time: 'Just Now', done: true },
    { title: 'AI Risk Analyzed', time: 'Pending Review', done: false },
    { title: 'Under Review by Dispatch', time: 'Pending', done: false },
    { title: 'Assigned to Unit', time: 'Pending', done: false },
    { title: 'Resolution & Clearance', time: 'Pending', done: false },
  ];

  try {
    const isDemo = (await demoMode(req)) ? 1 : 0;
    const staffId = staffSessions.resolve(req.headers.authorization?.slice(7))?.id || null;
    const staffCampus = staffId ? (await campus(staffId)) || null : null;

    const rawMedia = typeof req.body.media_url === 'string' ? req.body.media_url.trim() : '';
    const mediaUrl =
      rawMedia &&
      rawMedia.length <= 8000000 &&
      (rawMedia.startsWith('data:image/') || rawMedia.startsWith('https://'))
        ? rawMedia
        : null;

    await dbRun(
      `INSERT INTO incidents (id, category, location, description, date_reported, status, status_step, sla_remaining, assigned_officer, committee, timeline, demo_only, reporter, severity, campus, media_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        category || 'General Safety Issue',
        location || 'Not provided',
        description || 'User submitted report.',
        date_reported,
        status,
        status_step,
        sla_remaining,
        assigned_officer,
        committee,
        JSON.stringify(timeline),
        isDemo,
        anonymous ? null : staffId,
        ['Low', 'Medium', 'High', 'Critical'].includes(req.body.severity) ? req.body.severity : 'Unrated',
        staffCampus,
        mediaUrl,
      ],
    );

    return res.status(201).json({
      success: true,
      incident: {
        id,
        category,
        location,
        description,
        date_reported,
        status,
        status_step,
        sla_remaining,
        assigned_officer,
        committee,
        timeline,
        media_url: mediaUrl,
      },
    });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

export default router;
