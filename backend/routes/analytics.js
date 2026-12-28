import { campus } from '../services/sosTracking.js';
import express from 'express';
import db from '../db.js';
import { authenticateStaff, allowRoles } from '../security/staffAccess.js';
import { demoMode } from '../security/demoData.js';

const router = express.Router();
router.use(authenticateStaff, allowRoles('superadmin', 'officer', 'admin'));

// Aggregate only records available to the caller. Never return case details.
router.get('/charts', (req, res) => {
  try {
    const { from = '', to = '', category = '', area = '', severity = '' } = req.query;
    const incidents = db
      .prepare(
        'SELECT id,category,committee,created_at,status,location,severity FROM incidents WHERE demo_only=? AND (campus IS NULL OR campus=?)',
      )
      .all(+demoMode(req), campus(req.staff.id))
      .filter(
        (r) =>
          (!from || r.created_at.slice(0, 10) >= from) &&
          (!to || r.created_at.slice(0, 10) <= to) &&
          [
            [category, r.category],
            [area, r.location],
            [severity, r.severity],
          ].every(([q, v]) => !q || String(v).toLowerCase().includes(String(q).toLowerCase())),
      )
      .filter((row) => !/posh|icc|harass|stalking|sexual/i.test(`${row.category} ${row.committee}`))
      .filter(
        (row) => req.staff.role !== 'admin' || /infrastructure|dark spot|lighting|hazard/i.test(row.category),
      );
    const group = (key) =>
      Object.entries(
        incidents.reduce((a, r) => {
          const k = key(r);
          a[k] = (a[k] || 0) + 1;
          return a;
        }, Object.create(null)),
      );
    const trends = group((r) => r.created_at.slice(0, 10)).sort();
    const areas = group((r) => r.location).sort((a, b) => b[1] - a[1]);
    const comparisons = db
      .prepare(
        `SELECT d.location,t.updated_at FROM maintenance_tasks t JOIN dark_spots d ON d.id=t.hazard_id WHERE t.status='resolved' AND d.demo_only=? AND (d.campus IS NULL OR d.campus=?)`,
      )
      .all(+demoMode(req), campus(req.staff.id))
      .map((h) => {
        const end = Date.parse(h.updated_at + 'Z');
        const days = incidents
          .filter((i) => i.location.toLowerCase() === h.location.toLowerCase())
          .map((i) => (Date.parse(i.created_at + 'Z') - end) / 86400000);
        return {
          area: h.location,
          at: h.updated_at,
          before: days.filter((n) => n >= -30 && n < 0).length,
          after: days.filter((n) => n >= 0 && n < 30).length,
          complete: Date.now() - end >= 30 * 86400000,
        };
      })
      .filter((h) => h.before + h.after > 0);
    const categories = new Map();
    const hours = Array.from({ length: 24 }, (_, hour) => ({ hour, count: 0 }));
    let dated = 0;
    for (const row of incidents) {
      categories.set(row.category, (categories.get(row.category) || 0) + 1);
      const match = /(?:T|\s)(\d{2}):\d{2}/.exec(row.created_at || '');
      if (match && Number(match[1]) < 24) {
        hours[Number(match[1])].count++;
        dated++;
      }
    }
    const visibleIds = new Set(incidents.map((row) => row.id));
    if (req.staff.role !== 'admin' && !category && !severity && !area) {
      const alerts = db
        .prepare(
          'SELECT s.id,s.created_at FROM sos_alerts s JOIN users u ON u.id=s.user_id WHERE s.demo_only=? AND lower(trim(u.college_name))=?',
        )
        .all(+demoMode(req), campus(req.staff.id));
      for (const alert of alerts)
        if ((!from || alert.created_at.slice(0, 10) >= from) && (!to || alert.created_at.slice(0, 10) <= to))
          visibleIds.add(alert.id);
    }
    const assignments = db
      .prepare('SELECT emergency_id, history_json FROM qrt_assignments')
      .all()
      .filter((row) => visibleIds.has(row.emergency_id));
    const durations = [];
    let resolved = 0;
    for (const row of assignments) {
      let history;
      try {
        history = JSON.parse(row.history_json);
      } catch {
        continue;
      }
      if (!Array.isArray(history)) continue;
      const assigned = history.find((event) => event.status === 'assigned');
      const arrived = history.find((event) => event.status === 'arrived');
      if (history.some((event) => event.status === 'resolved')) resolved++;
      const elapsed = (Date.parse(arrived?.at) - Date.parse(assigned?.at)) / 60000;
      if (Number.isFinite(elapsed) && elapsed >= 0) durations.push(elapsed);
    }
    return res.json({
      total: incidents.length,
      dated,
      categories: [...categories]
        .map(([label, count]) => ({ label, count }))
        .sort((a, b) => b.count - a.count),
      hours,
      response: {
        assignments: assignments.length,
        resolved,
        arrivalSamples: durations.length,
        averageArrivalMinutes: durations.length
          ? durations.reduce((a, b) => a + b, 0) / durations.length
          : null,
      },
      comparisons,
      areas,
      trends,
      closed: incidents.filter((r) => r.status === 'Resolved').length,
      period: from || to ? (from || 'Beginning') + ' – ' + (to || 'Today') : 'All time',
      timezone: 'UTC',
    });
  } catch (error) {
    return res.status(500).json({ error: 'Unable to load analytics' });
  }
});

// GET /api/analytics/summary - Get live campus safety summary metrics
router.get('/summary', (req, res) => {
  try {
    const scope = demoMode(req) ? 1 : 0;
    const metric = db
      .prepare('SELECT * FROM safety_metrics WHERE demo_only = ? ORDER BY updated_at DESC LIMIT 1')
      .get(scope);
    const activeSOSCount = db
      .prepare("SELECT COUNT(*) as count FROM sos_alerts WHERE status = 'ACTIVE_DISPATCH' AND demo_only = ?")
      .get(scope);
    const activeIncidents = db
      .prepare("SELECT COUNT(*) as count FROM incidents WHERE status != 'Resolved' AND demo_only = ?")
      .get(scope);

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
