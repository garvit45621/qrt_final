import {record} from '../services/sosTracking.js';
import express from 'express';
import db from '../db.js';
import { authenticateStaff, allowRoles } from '../security/staffAccess.js';
import {
  generateAgnesRescuePlan,
  runBaselineDispatch,
  compareAgnesWithBaseline,
  runStandardBenchmarkSuite,
  classifyAcousticDistressTelemetry,
  generateSafeWalkEscortPlan,
  triagePoshIncidentWithAgnes,
  askAgnesSafetyCopilot,
  CAMPUS_WAYPOINTS,
  DEFAULT_QRT_UNITS,
} from '../services/agnesService.js';

const router = express.Router();
router.use('/posh-triage', (req, res) => res.status(410).json({ error: 'This module has been removed' }));

// Helper to fetch live darkspots from DB if none provided
function getLiveDarkSpots() {
  try {
    return db.prepare('SELECT title,location,severity,status FROM dark_spots WHERE campus IS NULL AND demo_only=0').all();
  } catch (e) {
    return [];
  }
}

// GET /api/agnes/status - Agnes AI status & capability telemetry
router.get('/status', (req, res) => {
  const apiKey = process.env.AGNES_API_KEY || '';
  const maskedKey = apiKey.length > 8 ? `${apiKey.slice(0, 7)}...${apiKey.slice(-4)}` : 'Not Configured';

  return res.json({
    success: true,
    platform: 'Agnes AI Physical AI Engine',
    track: 'Track 03: Science, Engineering & Physical AI (Open Challenge)',
    base_url: process.env.AGNES_BASE_URL || 'https://apihub.agnes-ai.com/v1',
    model: process.env.AGNES_MODEL || 'agnes-3.0-pro',
    api_key_configured: Boolean(apiKey && apiKey !== 'your-agnes-api-key-here'),
    masked_key: maskedKey,
    campus_waypoints_count: CAMPUS_WAYPOINTS.length,
    default_units_count: DEFAULT_QRT_UNITS.length,
    features: [
      'Multi-Constraint Physical Spatial Optimization',
      'Lumen-Aware Dynamic Darkspot Avoidance',
      'Cryptographic Telemetry & Traceability Hashing',
      'Reproducible Greedy Euclidean Baseline Benchmark',
      'Student Safe Corridor Evacuation Routing',
    ],
  });
});

// POST /api/agnes/rescue-plan - Synthesize Agnes AI Tactical Rescue Plan
router.post('/rescue-plan', authenticateStaff, allowRoles('officer'), async (req, res) => {
  try {
    const { incident, darkSpots, qrtUnits } = req.body;
    const targetIncident = incident || {
      id: `SOS-${Date.now().toString().slice(-4)}`,
      location_name: 'Campus Yelahanka Gate 2',
      latitude: 13.1332,
      longitude: 77.5670,
      severity: 'critical',
    };

    const effectiveDarkSpots = (darkSpots && darkSpots.length > 0) ? darkSpots : getLiveDarkSpots();
    const effectiveUnits = (qrtUnits && qrtUnits.length > 0) ? qrtUnits : DEFAULT_QRT_UNITS;

    const plan = await generateAgnesRescuePlan(targetIncident, effectiveDarkSpots, effectiveUnits);
    return res.json({ success: true, plan });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

// POST /api/agnes/compare-baseline - Compare Agnes AI vs. Baseline side-by-side
router.post('/compare-baseline', authenticateStaff, allowRoles('officer'), async (req, res) => {
  try {
    const { incident, darkSpots, qrtUnits } = req.body;
    const targetIncident = incident || {
      id: `SOS-${Date.now().toString().slice(-4)}`,
      location_name: 'Campus Cafeteria Rear Corridor',
      latitude: 13.1328,
      longitude: 77.5658,
      severity: 'critical',
    };

    const effectiveDarkSpots = (darkSpots && darkSpots.length > 0) ? darkSpots : getLiveDarkSpots();
    const effectiveUnits = (qrtUnits && qrtUnits.length > 0) ? qrtUnits : DEFAULT_QRT_UNITS;

    const comparison = await compareAgnesWithBaseline(targetIncident, effectiveDarkSpots, effectiveUnits);
    return res.json({ success: true, comparison });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

// GET /api/agnes/benchmarks - Run standard reproducible benchmark suite across 5 scenarios
router.get('/benchmarks', authenticateStaff, allowRoles('officer'), async (req, res) => {
  try {
    const benchmarkData = await runStandardBenchmarkSuite();
    return res.json({ success: true, benchmark: benchmarkData });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

// GET /api/agnes/waypoints - Retrieve static illuminated campus topology
router.get('/waypoints', (req, res) => {
  return res.json({ success: true, waypoints: CAMPUS_WAYPOINTS, qrtUnits: DEFAULT_QRT_UNITS });
});

// POST /api/agnes/acoustic-triage - Classify acoustic distress signature & auto-escalate SOS
router.post('/acoustic-triage', async (req, res) => {
  try {
    const {
      sos_id,
      audioTranscript,
      soundEventDescription,
      decibelSpike,
      frequencyProfile,
      durationSeconds,
    } = req.body;

    const triageResult = await classifyAcousticDistressTelemetry({
      audioTranscript: audioTranscript || '',
      soundEventDescription: soundEventDescription || 'Live acoustic stream',
      decibelSpike: decibelSpike !== undefined ? Number(decibelSpike) : 52,
      frequencyProfile: frequencyProfile || 'ambient_sensor',
      durationSeconds: durationSeconds ? Number(durationSeconds) : 3,
    });

    if (triageResult.auto_escalated && sos_id) {
      return authenticateStaff(req,res,()=>{
        if(!db.prepare('SELECT 1 FROM sos_tracking WHERE active=1 AND sos_id=? AND user_id=?').get(sos_id,req.staff.id))return res.status(404).json({error:'Active SOS unavailable'});
        record(sos_id,req.staff.id,'critical','Acoustic alert for officer review');
        return res.json({success:true,triage:triageResult});
      });
    }

    return res.json({ success: true, triage: triageResult });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

// POST /api/agnes/safewalk-plan - Compute safest illuminated Night Escort path avoiding darkspots
router.post('/safewalk-plan', async (req, res) => {
  try {
    const { origin, destination } = req.body;
    const plan = await generateSafeWalkEscortPlan(origin, destination, getLiveDarkSpots());
    return res.json({ success: true, plan });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

// POST /api/agnes/copilot - Grounded Campus Safety Q&A ("Ask Agnes")
router.post('/copilot', async (req, res) => {
  try {
    const { question, userRole } = req.body;
    const reply = await askAgnesSafetyCopilot({ question, userRole, darkSpots: getLiveDarkSpots() });
    return res.json({ success: true, reply });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

export default router;
