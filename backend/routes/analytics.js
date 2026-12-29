import { campus } from '../services/sosTracking.js';
import express from 'express';
import { dbAll, dbGet } from '../db/adapter.js';
import { authenticateStaff, allowRoles } from '../security/staffAccess.js';
import { demoMode } from '../security/demoData.js';

const router = express.Router();
router.use(authenticateStaff, allowRoles('superadmin', 'officer', 'admin'));

const toIsoString = (v) => (v instanceof Date ? v.toISOString() : String(v || ''));

router.get('/charts', async (req, res) => {
  try {
    const { from = '', to = '', category = '', area = '', severity = '' } = req.query;
    const isDemo = (await demoMode(req)) ? 1 : 0;
    const staffCampus = await campus(req.staff.id);
    const rawIncidents = await dbAll(
      'SELECT id,category,committee,created_at,status,location,severity FROM incidents WHERE demo_only=? AND (campus IS NULL OR campus=?)',
      [isDemo, staffCampus],
    );
    const incidents = rawIncidents
      .map((r) => ({ ...r, created_at: toIsoString(r.created_at) }))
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
    const seenIds = new Set(incidents.map((r) => r.id));
    if (req.staff.role !== 'admin') {
      const sosRows = await dbAll(
        `SELECT s.id, s.status, s.created_at, s.location_name, s.acoustic_triage
         FROM sos_alerts s LEFT JOIN users u ON u.id = s.user_id
         WHERE s.demo_only = ? AND (u.college_name IS NULL OR lower(trim(u.college_name)) = ?)`,
        [isDemo, staffCampus],
      );
      for (const s of sosRows) {
        if (seenIds.has(s.id)) continue;
        const createdAt = toIsoString(s.created_at);
        let sev = 'HIGH';
        try {
          if (s.acoustic_triage && String(s.acoustic_triage).trim().startsWith('{')) {
            sev = JSON.parse(s.acoustic_triage).threat_level || 'HIGH';
          }
        } catch {}
        const loc = s.location_name || 'Campus';
        const row = {
          id: s.id,
          category: 'Emergency SOS',
          committee: '',
          created_at: createdAt,
          status: s.status === 'RESOLVED' ? 'Resolved' : s.status || 'Active',
          location: loc,
          severity: sev,
        };
        if (
          (!from || createdAt.slice(0, 10) >= from) &&
          (!to || createdAt.slice(0, 10) <= to) &&
          (!category || 'emergency sos'.includes(String(category).toLowerCase())) &&
          (!area || loc.toLowerCase().includes(String(area).toLowerCase())) &&
          (!severity || sev.toLowerCase().includes(String(severity).toLowerCase()))
        ) {
          incidents.push(row);
          seenIds.add(s.id);
        }
      }
    }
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
    const resolvedTasks = await dbAll(
      `SELECT d.location,t.updated_at FROM maintenance_tasks t JOIN dark_spots d ON d.id=t.hazard_id WHERE t.status='resolved' AND d.demo_only=? AND (d.campus IS NULL OR d.campus=?)`,
      [isDemo, staffCampus],
    );
    const comparisons = resolvedTasks
      .map((h) => {
        const updatedAt = toIsoString(h.updated_at);
        const end = Date.parse(updatedAt.endsWith('Z') ? updatedAt : updatedAt + 'Z');
        const days = incidents
          .filter((i) => i.location.toLowerCase() === h.location.toLowerCase())
          .map((i) => (Date.parse(i.created_at.endsWith('Z') ? i.created_at : i.created_at + 'Z') - end) / 86400000);
        return {
          area: h.location,
          at: updatedAt,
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
      const alerts = await dbAll(
        'SELECT s.id,s.created_at FROM sos_alerts s JOIN users u ON u.id=s.user_id WHERE s.demo_only=? AND lower(trim(u.college_name))=?',
        [isDemo, staffCampus],
      );
      for (const alert of alerts) {
        const created = toIsoString(alert.created_at);
        if ((!from || created.slice(0, 10) >= from) && (!to || created.slice(0, 10) <= to))
          visibleIds.add(alert.id);
      }
    }
    const assignments = (
      await dbAll('SELECT emergency_id, status, history_json, created_at, updated_at FROM qrt_assignments')
    ).filter((row) => visibleIds.has(row.emergency_id));
    const durations = [];
    let resolved = 0;
    for (const row of assignments) {
      let history = [];
      try {
        const parsed = JSON.parse(row.history_json || '[]');
        if (Array.isArray(parsed)) history = parsed;
      } catch {}
      const assigned = history.find((event) => event.status === 'assigned');
      const arrived = history.find((event) => event.status === 'arrived');
      if (row.status === 'resolved' || history.some((event) => event.status === 'resolved')) resolved++;
      const startAt = assigned?.at || toIsoString(row.created_at);
      const endAt = arrived?.at || (row.status === 'resolved' ? toIsoString(row.updated_at) : null);
      const elapsed = (Date.parse(endAt) - Date.parse(startAt)) / 60000;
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

router.get('/summary', async (req, res) => {
  try {
    const scope = (await demoMode(req)) ? 1 : 0;
    const metric = await dbGet(
      'SELECT * FROM safety_metrics WHERE demo_only = ? ORDER BY updated_at DESC LIMIT 1',
      [scope],
    );
    const activeSOSCount = await dbGet(
      "SELECT COUNT(*) as count FROM sos_alerts WHERE status = 'ACTIVE_DISPATCH' AND demo_only = ?",
      [scope],
    );
    const activeIncidents = await dbGet(
      "SELECT COUNT(*) as count FROM incidents WHERE status != 'Resolved' AND demo_only = ?",
      [scope],
    );

    return res.json({
      success: true,
      metrics: {
        campus_safety_index: metric?.campus_index ?? null,
        active_qrt_units: metric?.active_qrt_units ?? null,
        posh_compliance: metric?.posh_compliance ?? null,
        active_sos_alerts: Number(activeSOSCount?.count || 0),
        active_incidents: Number(activeIncidents?.count || 0),
        avg_sla_minutes: metric?.avg_sla_minutes ?? null,
      },
    });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

router.get('/heatmap', async (req, res) => {
  try {
    const scope = (await demoMode(req)) ? 1 : 0;
    const staffCampus = await campus(req.staff.id);
    const [sosRows, darkSpotRows] = await Promise.all([
      dbAll(
        'SELECT id, latitude, longitude, location_name, status, created_at FROM sos_alerts WHERE demo_only = ? ORDER BY created_at DESC LIMIT 200',
        [scope],
      ),
      dbAll(
        'SELECT id, title, location, latitude, longitude, severity, lumens, status FROM dark_spots WHERE demo_only = ? AND (campus IS NULL OR campus = ?) ORDER BY reported_at DESC LIMIT 200',
        [scope, staffCampus],
      ),
    ]);

    const sosPoints = sosRows
      .filter(
        (r) =>
          r.latitude != null &&
          r.longitude != null &&
          Number.isFinite(Number(r.latitude)) &&
          Number.isFinite(Number(r.longitude)) &&
          (Number(r.latitude) !== 0 || Number(r.longitude) !== 0),
      )
      .map((r) => ({
        id: r.id,
        latitude: Number(r.latitude),
        longitude: Number(r.longitude),
        location_name: r.location_name || 'Campus Zone',
        status: r.status,
      }));

    const darkSpots = darkSpotRows
      .filter(
        (d) =>
          d.latitude != null &&
          d.longitude != null &&
          Number.isFinite(Number(d.latitude)) &&
          Number.isFinite(Number(d.longitude)) &&
          (Number(d.latitude) !== 0 || Number(d.longitude) !== 0),
      )
      .map((d) => ({
        id: d.id,
        title: d.title,
        location: d.location,
        latitude: Number(d.latitude),
        longitude: Number(d.longitude),
        severity: d.severity,
        lumens: Number(d.lumens ?? 0),
        status: d.status,
      }));

    return res.json({ success: true, sosPoints, darkSpots });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

export default router;
