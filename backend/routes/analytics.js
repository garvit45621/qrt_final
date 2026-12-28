import express from 'express';
import db from '../db.js';
import { authenticateStaff, allowRoles } from '../security/staffAccess.js';
import { demoMode } from '../security/demoData.js';

const router = express.Router();
router.use(authenticateStaff, allowRoles('superadmin', 'officer', 'admin'));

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
