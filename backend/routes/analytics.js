import express from 'express';
import db from '../db.js';
import { authenticateStaff, allowRoles } from '../security/staffAccess.js';
import { demoMode } from '../security/demoData.js';

const router = express.Router();
router.use(authenticateStaff, allowRoles('superadmin', 'officer', 'admin'));

// Aggregate only records available to the caller. Never return case details.
router.get('/charts', (req, res) => {
  try {
    const incidents = db.prepare('SELECT id, category, committee, created_at, status FROM incidents').all()
      .filter(row => !/posh|icc|harass|stalking|sexual/i.test(`${row.category} ${row.committee}`))
      .filter(row => req.staff.role !== 'admin' || /infrastructure|dark spot|lighting|hazard/i.test(row.category));
    const categories = new Map();
    const hours = Array.from({ length: 24 }, (_, hour) => ({ hour, count: 0 }));
    let dated = 0;
    for (const row of incidents) {
      categories.set(row.category, (categories.get(row.category) || 0) + 1);
      const match = /(?:T|\s)(\d{2}):\d{2}/.exec(row.created_at || '');
      if (match && Number(match[1]) < 24) { hours[Number(match[1])].count++; dated++; }
    }
    const visibleIds = new Set(incidents.map(row => row.id));
    const assignments = db.prepare('SELECT emergency_id, history_json FROM qrt_assignments').all()
      .filter(row => visibleIds.has(row.emergency_id));
    const durations = [];
    let resolved = 0;
    for (const row of assignments) {
      let history;
      try { history = JSON.parse(row.history_json); } catch { continue; }
      if (!Array.isArray(history)) continue;
      const assigned = history.find(event => event.status === 'assigned');
      const arrived = history.find(event => event.status === 'arrived');
      if (history.some(event => event.status === 'resolved')) resolved++;
      const elapsed = (Date.parse(arrived?.at) - Date.parse(assigned?.at)) / 60000;
      if (Number.isFinite(elapsed) && elapsed >= 0) durations.push(elapsed);
    }
    return res.json({ total: incidents.length, dated, categories: [...categories].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count), hours,
      response: { assignments: assignments.length, resolved, arrivalSamples: durations.length, averageArrivalMinutes: durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : null },
      period: 'All time', timezone: 'UTC' });
  } catch (error) { return res.status(500).json({ error: 'Unable to load analytics' }); }
});

// GET /api/analytics/summary - Get live campus safety summary metrics
router.get('/summary', (req, res) => {
  try {
    const scope = demoMode(req) ? 1 : 0;
    const metric = db.prepare('SELECT * FROM safety_metrics WHERE demo_only = ? ORDER BY updated_at DESC LIMIT 1').get(scope);
    const activeSOSCount = db.prepare("SELECT COUNT(*) as count FROM sos_alerts WHERE status = 'ACTIVE_DISPATCH' AND demo_only = ?").get(scope);
    const activeIncidents = db.prepare("SELECT COUNT(*) as count FROM incidents WHERE status != 'Resolved' AND demo_only = ?").get(scope);

    return res.json({
      success: true,
      metrics: {
        campus_safety_index: metric?.campus_index ?? null,
        active_qrt_units: metric?.active_qrt_units ?? null,
        posh_compliance: metric?.posh_compliance ?? null,
        active_sos_alerts: activeSOSCount ? activeSOSCount.count : 0,
        active_incidents: activeIncidents.count,
        avg_sla_minutes: metric?.avg_sla_minutes ?? null,
      },
    });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

export default router;
