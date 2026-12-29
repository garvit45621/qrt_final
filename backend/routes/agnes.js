import {record, sameCampus} from '../services/sosTracking.js';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dbAll, dbGet } from '../db/adapter.js';
import { authenticateStaff, allowRoles } from '../security/staffAccess.js';
import {
  generateAgnesRescuePlan,
  deterministicPhysicalRescueSolver,
  runBaselineDispatch,
  compareAgnesWithBaseline,
  runStandardBenchmarkSuite,
  classifyAcousticDistressTelemetry,
  generateSafeWalkEscortPlan,
  triagePoshIncidentWithAgnes,
  askAgnesSafetyCopilot,
  askAgnesMedicalAssistant,
  CAMPUS_WAYPOINTS,
  DEFAULT_QRT_UNITS,
} from '../services/agnesService.js';
import { loadPersonalVoiceModel, predictScreamFromWav } from '../services/screamDetectorService.js';
import rescuePlans from './rescuePlans.js';

const __agnesDir = path.dirname(fileURLToPath(import.meta.url));
const VOICE_DATA_DIR = path.join(__agnesDir, '..', 'data', 'my_voice');

const router = express.Router();
router.use(rescuePlans);
router.use('/posh-triage', (req, res) => res.status(410).json({ error: 'This module has been removed' }));

// Helper to fetch live darkspots from DB if none provided
async function getLiveDarkSpots() {
  try {
    return await dbAll('SELECT title,location,severity,status FROM dark_spots WHERE campus IS NULL AND demo_only=0');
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
router.post('/rescue-plan', authenticateStaff, allowRoles('officer', 'qrt'), async (req, res) => {
  try {
    const sosId = req.body.sosId;
    if (!sosId) return res.status(400).json({ error: 'sosId is required' });

    const incident = await dbGet(
      "SELECT id, user_id, location_name, latitude, longitude, status, acoustic_triage, created_at FROM sos_alerts WHERE id=? AND status NOT IN ('RESOLVED','CANCELLED')",
      [sosId],
    );
    if (!incident) return res.status(404).json({ error: 'Active SOS unavailable' });

    if (req.staff.role === 'qrt') {
      const assigned = await dbGet(
        "SELECT 1 FROM qrt_assignments WHERE emergency_id = ? AND responder_id = ? AND status NOT IN ('resolved', 'rejected')",
        [sosId, req.staff.id],
      );
      if (!assigned) return res.status(404).json({ error: 'Active SOS unavailable' });
    } else if (!(await sameCampus(incident.user_id, req.staff.id))) {
      return res.status(404).json({ error: 'Active SOS unavailable' });
    }

    const [latestLoc, allResponders, busyRows, hazards] = await Promise.all([
      dbGet('SELECT latitude, longitude, accuracy, received_at FROM sos_locations WHERE sos_id = ? ORDER BY id DESC LIMIT 1', [sosId]),
      dbAll("SELECT id, name FROM users WHERE role='qrt' AND disabled=0 AND registration_pending=0"),
      dbAll("SELECT DISTINCT responder_id FROM qrt_assignments WHERE status NOT IN ('resolved','rejected')"),
      dbAll(
        "SELECT title, location, severity, lumens, latitude, longitude FROM dark_spots WHERE status!='Resolved' AND demo_only=0 AND (campus IS NULL OR campus=(SELECT lower(trim(college_name)) FROM users WHERE id=?))",
        [req.staff.id],
      ),
    ]);

    const busySet = new Set(busyRows.map((r) => r.responder_id));
    const available = [];
    for (const user of allResponders) {
      if (busySet.has(user.id)) continue;
      if (await sameCampus(user.id, req.staff.id)) available.push(user);
    }

    const targetLat = latestLoc?.latitude ?? incident.latitude;
    const targetLng = latestLoc?.longitude ?? incident.longitude;
    const solverIncident = {
      ...incident,
      latitude: targetLat ?? 13.1332,
      longitude: targetLng ?? 77.5670,
    };

    const agnesUnits = DEFAULT_QRT_UNITS.filter((u) => available.some((a) => a.id === u.id));
    let agnesPlan;
    try {
      agnesPlan = await Promise.race([
        generateAgnesRescuePlan(solverIncident, hazards, agnesUnits.length ? agnesUnits : DEFAULT_QRT_UNITS),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 3000)),
      ]);
    } catch {
      agnesPlan = deterministicPhysicalRescueSolver(solverIncident, hazards, agnesUnits.length ? agnesUnits : DEFAULT_QRT_UNITS);
    }

    await record(incident.id, req.staff.id, 'agnes_plan_generated');

    return res.json({
      success: true,
      plan: {
        sosId: incident.id,
        generatedAt: new Date().toISOString(),
        availableResponders: available,
        nearbyReports: hazards.filter((h) => h.location.toLowerCase() === (incident.location_name || '').toLowerCase()),
        guidance: agnesPlan?.student_guidance?.action || 'Follow illuminated pathways to reach the person safely.',
        location: {
          name: incident.location_name || 'Campus',
          latitude: targetLat ?? null,
          longitude: targetLng ?? null,
          accuracy: latestLoc?.accuracy ?? null,
          updatedAt: latestLoc?.received_at ?? incident.created_at,
        },
        severity: incident.acoustic_triage || 'HIGH',
        etaSeconds: agnesPlan?.metrics?.eta_seconds ?? 90,
        distanceMeters: agnesPlan?.metrics?.transit_distance_meters ?? 250,
        safetyScore: agnesPlan?.metrics?.route_safety_score ?? 88,
        averageRouteLumens: agnesPlan?.metrics?.average_route_lumens ?? 95,
        darkspotAvoidancePct: agnesPlan?.metrics?.darkspot_avoidance_rate_pct ?? 100,
        traversedHazardsCount: agnesPlan?.metrics?.traversed_hazards_count ?? 0,
        hazardExposureScore: agnesPlan?.metrics?.hazard_exposure_score ?? 8,
        routingStrategy: agnesPlan?.routing_strategy || 'Illuminated Corridor Priority',
        illuminatedCorridor: agnesPlan?.student_guidance?.illuminated_corridor || '',
        assignedUnitInfo: agnesPlan?.assigned_unit || null,
        traceability: agnesPlan?.traceability || null,
        modelVersion: agnesPlan?.model_version || process.env.AGNES_MODEL || 'agnes-3.0-pro',
        waypoints: agnesPlan?.waypoints || [],
        hazardsToAvoid: hazards.slice(0, 5).map((h) => ({
          title: h.title,
          location: h.location,
          severity: h.severity,
          lumens: h.lumens,
        })),
        warnings: agnesPlan?.tactical_mitigations || [],
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

// POST /api/agnes/compare-baseline - Compare Agnes AI vs. Baseline side-by-side
router.post('/compare-baseline', authenticateStaff, allowRoles('officer', 'superadmin'), async (req, res) => {
  try {
    const { incident, darkSpots, qrtUnits } = req.body;
    const targetIncident = incident || {
      id: `SOS-${Date.now().toString().slice(-4)}`,
      location_name: 'Campus Cafeteria Rear Corridor',
      latitude: 13.1328,
      longitude: 77.5658,
      severity: 'critical',
    };

    const effectiveDarkSpots = (darkSpots && darkSpots.length > 0) ? darkSpots : await getLiveDarkSpots();
    const effectiveUnits = (qrtUnits && qrtUnits.length > 0) ? qrtUnits : DEFAULT_QRT_UNITS;

    const comparison = await compareAgnesWithBaseline(targetIncident, effectiveDarkSpots, effectiveUnits);
    return res.json({ success: true, comparison });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

// GET /api/agnes/benchmarks - Run standard reproducible benchmark suite across 5 scenarios
router.get('/benchmarks', authenticateStaff, allowRoles('officer', 'superadmin'), async (req, res) => {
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

// POST /api/agnes/analyze-audio - Run trained acoustic scream model on WAV audio (base64)
router.post('/analyze-audio', async (req, res) => {
  try {
    const rawBase64 = req.body.audio_base64 || req.body.wav_base64 || '';
    if (!rawBase64) {
      return res.status(400).json({ success: false, error: 'audio_base64 (WAV) is required' });
    }
    const wavBuffer = Buffer.from(String(rawBase64), 'base64');
    const prediction = predictScreamFromWav(wavBuffer);
    if (prediction.error) {
      return res.status(400).json({ success: false, ...prediction });
    }
    const triage = await classifyAcousticDistressTelemetry({
      audioTranscript: req.body.audioTranscript || '',
      soundEventDescription: `Trained Scream Model: ${prediction.threat_level} (${Math.round(prediction.scream_probability * 100)}% scream confidence)`,
      decibelSpike: prediction.is_scream ? 88 : 55,
      frequencyProfile: 'trained_scream_mlp',
      durationSeconds: 3,
    });
    return res.json({ success: true, ...prediction, triage });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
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
      return authenticateStaff(req, res, async () => {
        if (!(await dbGet('SELECT 1 FROM sos_tracking WHERE active=1 AND sos_id=? AND user_id=?', [sos_id, req.staff.id]))) {
          return res.status(404).json({ error: 'Active SOS unavailable' });
        }
        await record(sos_id, req.staff.id, 'critical', 'Acoustic alert for officer review');
        return res.json({ success: true, triage: triageResult });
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
    const plan = await generateSafeWalkEscortPlan(origin, destination, await getLiveDarkSpots());
    return res.json({ success: true, plan });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

// POST /api/agnes/copilot - Grounded Campus Safety Q&A ("Ask Agnes")
router.post('/copilot', async (req, res) => {
  try {
    const { question, userRole } = req.body;
    const reply = await askAgnesSafetyCopilot({ question, userRole, darkSpots: await getLiveDarkSpots() });
    return res.json({ success: true, reply });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

// POST /api/agnes/medical-assistant - Fast medical assistance chatbot for QRT responders
router.post('/medical-assistant', authenticateStaff, allowRoles('qrt', 'officer', 'superadmin'), async (req, res) => {
  try {
    const { question, sosId } = req.body;
    if (typeof question !== 'string' || !question.trim()) {
      return res.status(400).json({ error: 'Please enter a medical question or symptom.' });
    }
    let incident = null;
    if (sosId) {
      incident = await dbGet('SELECT id, location_name, acoustic_triage, status FROM sos_alerts WHERE id = ?', [sosId]);
    }
    const advice = await askAgnesMedicalAssistant({ question: question.trim(), incident });
    return res.json({ success: true, advice });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

export default router;

// GET /api/agnes/voice-enroll - 1-click browser voice recorder for personal "Help" / "Bachao" training
router.get('/voice-enroll', (req, res) => {
  res.setHeader('Content-Type', 'text/html');
  res.send(`<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Train Personal Voice SOS ("Help" / "Bachao")</title>
  <style>
    body { font-family: -apple-system, sans-serif; background: #faf5ee; color: #1f1b16; display: flex; justify-content: center; align-items: center; min-height: 100vh; margin: 0; padding: 16px; }
    .card { background: #fff; padding: 28px; border-radius: 20px; border: 1px solid #e5ded3; max-width: 460px; width: 100%; box-shadow: 0 12px 30px rgba(0,0,0,0.06); }
    button { border: none; padding: 12px 16px; border-radius: 12px; font-weight: 700; cursor: pointer; width: 100%; margin-top: 10px; font-size: 14px; }
    .rec { background: #dc2626; color: #fff; }
    .neg { background: #f3ede4; color: #1f1b16; border: 1px solid #d6c8b8; }
    .train { background: #1f1b16; color: #fff; margin-top: 16px; }
    .status { font-size: 13px; margin-top: 12px; font-weight: 600; color: #065f46; }
  </style>
</head>
<body>
  <div class="card">
    <h2>Train Voice SOS to Your Voice</h2>
    <p style="font-size:13px;color:#57534e;">Record at least 5–10 clips of your voice saying <b>"Help"</b> or <b>"Bachao"</b> (2 seconds each), then click Train.</p>
    <button class="rec" onclick="recordClip('trigger', 'Help / Bachao')">Record 2s: Say "Help!" or "Bachao!"</button>
    <button class="neg" onclick="recordClip('other', 'Normal Speech / Noise')">Record 2s: Normal talking / noise (optional)</button>
    <button class="train" onclick="trainModel()">Train My Voice Model</button>
    <div id="status" class="status">Ready.</div>
  </div>
  <script>
    function encodeWav(samples, sampleRate) {
      const buf = new ArrayBuffer(44 + samples.length * 2);
      const view = new DataView(buf);
      const writeStr = (o, s) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };
      writeStr(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); writeStr(8, 'WAVE');
      writeStr(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
      view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
      writeStr(36, 'data'); view.setUint32(40, samples.length * 2, true);
      let off = 44;
      for (let i = 0; i < samples.length; i++) {
        const s = Math.max(-1, Math.min(1, samples[i]));
        view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
        off += 2;
      }
      return new Blob([buf], { type: 'audio/wav' });
    }
    async function recordClip(kind, label) {
      const st = document.getElementById('status');
      st.textContent = 'Recording 2s (' + label + ')...';
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const ctx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 16000 });
      const src = ctx.createMediaStreamSource(stream);
      const proc = ctx.createScriptProcessor(4096, 1, 1);
      const chunks = [];
      proc.onaudioprocess = (e) => chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)));
      src.connect(proc); proc.connect(ctx.destination);
      await new Promise(r => setTimeout(r, 2000));
      proc.disconnect(); src.disconnect(); stream.getTracks().forEach(t => t.stop());
      const total = chunks.reduce((a, c) => a + c.length, 0);
      const merged = new Float32Array(total);
      let idx = 0; chunks.forEach(c => { merged.set(c, idx); idx += c.length; });
      const wavBlob = encodeWav(merged, ctx.sampleRate);
      await ctx.close();
      const b64 = await new Promise(res => { const fr = new FileReader(); fr.onloadend = () => res(fr.result.split(',')[1]); fr.readAsDataURL(wavBlob); });
      const resp = await fetch('/api/agnes/voice-enroll/save', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, wav_base64: b64 }) }).then(r => r.json());
      st.textContent = resp.success ? ('Saved! Total trigger clips: ' + resp.triggerCount + ' | Other: ' + resp.otherCount) : ('Error: ' + resp.error);
    }
    async function trainModel() {
      const st = document.getElementById('status');
      st.textContent = 'Training on your voice...';
      const resp = await fetch('/api/agnes/voice-enroll/train', { method: 'POST' }).then(r => r.json());
      st.textContent = resp.success ? ('Trained! Accuracy: ' + (resp.accuracy * 100).toFixed(1) + '% (' + resp.user_clips + ' clips)') : ('Error: ' + resp.error);
    }
  </script>
</body>
</html>`);
});

router.post('/voice-enroll/save', (req, res) => {
  try {
    const kind = req.body.kind === 'other' ? 'other' : 'trigger';
    const b64 = String(req.body.wav_base64 || '');
    if (!b64) return res.status(400).json({ success: false, error: 'wav_base64 is required' });
    const dir = path.join(VOICE_DATA_DIR, kind);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `voice-${Date.now()}.wav`), Buffer.from(b64, 'base64'));
    const triggerDir = path.join(VOICE_DATA_DIR, 'trigger');
    const otherDir = path.join(VOICE_DATA_DIR, 'other');
    const triggerCount = fs.existsSync(triggerDir) ? fs.readdirSync(triggerDir).filter(f => f.endsWith('.wav')).length : 0;
    const otherCount = fs.existsSync(otherDir) ? fs.readdirSync(otherDir).filter(f => f.endsWith('.wav')).length : 0;
    return res.json({ success: true, triggerCount, otherCount });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/voice-enroll/train', (req, res) => {
  const scriptPath = path.join(__agnesDir, '..', 'scripts', 'trainPersonalVoiceModel.py');
  execFile('python3', [scriptPath], { timeout: 60000 }, (err, stdout, stderr) => {
    if (err) return res.status(400).json({ success: false, error: stderr || err.message });
    try {
      loadPersonalVoiceModel(true);
      const parsed = JSON.parse(stdout.trim().split('\n').pop() || '{}');
      return res.json({ success: true, ...parsed });
    } catch {
      return res.json({ success: true, output: stdout });
    }
  });
});
