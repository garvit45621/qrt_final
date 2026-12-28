import { campus, record } from '../services/sosTracking.js';
import { randomUUID } from 'node:crypto';
import { staffSessions } from '../security/staffAccess.js';
import express from 'express';
import db from '../db.js';
import { authenticateStaff, allowRoles } from '../security/staffAccess.js';
import { demoMode } from '../security/demoData.js';

const router = express.Router();

// GET /api/incidents - List all incidents
router.get('/', authenticateStaff, allowRoles('officer', 'admin'), (req, res) => {
  try {
    const rawIncidents = db
      .prepare(
        'SELECT * FROM incidents WHERE demo_only = ? AND (campus IS NULL OR campus=?) ORDER BY created_at DESC',
      )
      .all(+demoMode(req), campus(req.staff.id));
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

router.get('/mine', authenticateStaff, (req, res) => {
  const reports = db
    .prepare('SELECT id,category,status,created_at FROM incidents WHERE reporter=? ORDER BY created_at DESC')
    .all(req.staff.id);
  for (const report of reports)
    report.events = db
      .prepare('SELECT action,at FROM safety_events WHERE subject=? ORDER BY id')
      .all(report.id);
  res.json({ reports });
});
router.patch('/:id/status', authenticateStaff, allowRoles('officer'), (req, res) => {
  const { status } = req.body;
  if (!['Under Review', 'In Investigation', 'Escalated', 'Resolved'].includes(status))
    return res.status(400).json({ error: 'Invalid status' });
  const row = db
    .prepare('SELECT * FROM incidents WHERE id=? AND demo_only=? AND (campus IS NULL OR campus=?)')
    .get(req.params.id, +demoMode(req), campus(req.staff.id));
  if (!row || /posh|icc|harass|stalking|sexual/i.test(row.category + ' ' + row.committee))
    return res.status(404).json({ error: 'Report unavailable' });
  if (
    row.status === 'Resolved' ||
    db
      .prepare("SELECT 1 FROM qrt_assignments WHERE emergency_id=? AND status NOT IN ('resolved','rejected')")
      .get(row.id)
  )
    return res
      .status(409)
      .json({ error: 'Closed or assigned. Use the responder workflow for assigned reports.' });
  db.prepare('UPDATE incidents SET status=? WHERE id=?').run(status, row.id);
  record(row.id, req.staff.id, status);
  res.json({ success: true });
});
// POST /api/incidents - File a new incident report
router.post('/', (req, res) => {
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
    const stmt = db.prepare(`
      INSERT INTO incidents (id, category, location, description, date_reported, status, status_step, sla_remaining, assigned_officer, committee, timeline, demo_only, reporter, severity, campus)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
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
      demoMode(req) ? 1 : 0,
      anonymous ? null : staffSessions.resolve(req.headers.authorization?.slice(7))?.id || null,
      ['Low', 'Medium', 'High', 'Critical'].includes(req.body.severity) ? req.body.severity : 'Unrated',
      campus(staffSessions.resolve(req.headers.authorization?.slice(7))?.id || '') || null,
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
      },
    });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

export default router;
