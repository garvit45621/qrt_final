import express from 'express';
import db from '../db.js';
import { authenticateStaff, allowRoles } from '../security/staffAccess.js';
import { demoMode } from '../security/demoData.js';
import twilio from 'twilio';
import { classifyAcousticDistressTelemetry, deterministicPhysicalRescueSolver, DEFAULT_QRT_UNITS } from '../services/agnesService.js';
import { predictScreamFromWav } from '../services/screamDetectorService.js';
import { getWhatsAppGatewayStatus, getWhatsAppSubscribers, isBaileysConnected, sendUnlimitedWhatsApp } from '../services/whatsappBaileysService.js';
import { stopTracking, record, sameCampus } from '../services/sosTracking.js';

const router = express.Router();
router.use((req, res, next) => {
  if (req.method !== 'GET' && demoMode(req)) return res.status(403).json({ error: 'Demo accounts cannot change or send SOS alerts.' });
  if (req.method === 'POST' && req.path === '/trigger') return next();
  if (req.method === 'GET' && /^\/[^/]+\/status$/.test(req.path)) return next();
  const roles = (req.method === 'GET' && req.path === '/active') || (req.method === 'POST' && (req.path.endsWith('/resolve') || req.path.endsWith('/acknowledge')))
    ? ['officer', 'qrt']
    : ['officer'];
  return authenticateStaff(req, res, () => allowRoles(...roles)(req, res, next));
});

function visible(req,alert) {
  if (!alert || Boolean(alert.demo_only)!==demoMode(req)) return false;
  if (req.staff.role==='qrt') return !!db.prepare("SELECT 1 FROM qrt_assignments WHERE emergency_id=? AND responder_id=? AND status NOT IN ('resolved','rejected')").get(alert.id,req.staff.id);
  return !db.prepare('SELECT 1 FROM users WHERE id=? AND college_name IS NOT NULL').get(alert.user_id) || sameCampus(alert.user_id,req.staff.id);
}
router.param('id',(req,res,next,id)=>{
  if(req.staff?.role==='qrt' && req.method==='POST')return res.status(403).json({error:'Use assignment status transitions.'});
  if(req.staff && !visible(req,db.prepare('SELECT * FROM sos_alerts WHERE id=?').get(id))) return res.status(404).json({error:'Alert unavailable'});
  next();
});
router.post('/:id/events',allowRoles('officer'),(req,res)=>{
  const {action,note}=req.body;
  if(!['note','critical'].includes(action)||typeof note!=='string'||!note.trim()||note.length>1000) return res.status(400).json({error:'Provide a note up to 1000 characters.'});
  record(req.params.id,req.staff.id,action,note.trim());
  res.json({success:true});
});
// Helper to initialize Twilio client safely
function getTwilioClient() {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  if (accountSid && authToken && accountSid.startsWith('AC')) {
    try {
      return twilio(accountSid, authToken);
    } catch (e) {
      console.warn('[TWILIO] Initialization warning:', e.message);
    }
  }
  return null;
}

// Unified WhatsApp Dispatch (Priority 1: Unlimited Free Baileys Gateway; Fallback: Green API)
export async function sendGreenApiWhatsApp(messageBody, targetPhone) {
  if(process.env.SURAKSHA_PREVIEW==='1')return {success:false,error:'Preview messaging disabled'};
  const fallbackSubscriber = getWhatsAppSubscribers()[0]?.phone || '';
  const linkedWaPhone = getWhatsAppGatewayStatus()?.linkedSenderPhone || '';
  const effectiveTarget = targetPhone || process.env.GREENAPI_PHONE || process.env.EMERGENCY_RECIPIENT_PHONE || fallbackSubscriber || linkedWaPhone || '';
  if (!effectiveTarget.replace(/[^0-9]/g, '')) {
    return { success: false, error: 'No recipient WhatsApp number configured.' };
  }

  // 1. Prefer Unlimited Free Baileys Gateway when linked
  if (isBaileysConnected()) {
    const baileysRes = await sendUnlimitedWhatsApp(effectiveTarget, messageBody);
    if (baileysRes.success) {
      return baileysRes;
    }
    console.warn('[BAILEYS FALLBACK WARNING]', baileysRes.error);
  }

  // 2. Fallback to Green API if credentials are configured
  const idInstance = process.env.GREENAPI_ID_INSTANCE;
  const apiTokenInstance = process.env.GREENAPI_API_TOKEN_INSTANCE;
  if (!idInstance || !apiTokenInstance) {
    return {
      success: false,
      error: 'Sender WhatsApp gateway not linked yet. Click "Link Unlimited Free Sender (Phone Code)" inside the WhatsApp modal once.',
    };
  }

  let phoneClean = effectiveTarget.replace(/[^0-9]/g, '');
  if (phoneClean.length === 10) {
    phoneClean = '91' + phoneClean;
  }
  const host = idInstance.startsWith('7107') ? '7107.api.greenapi.com' : 'api.green-api.com';
  const url = `https://${host}/waInstance${idInstance}/sendMessage/${apiTokenInstance}`;

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chatId: `${phoneClean}@c.us`,
        message: messageBody,
      }),
    });
    const data = await response.json();
    if (data && data.idMessage) {
      return { success: true, idMessage: data.idMessage, provider: 'green_api' };
    }
    return { success: false, error: JSON.stringify(data) };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

// GET /api/sos/active - List active SOS distress alerts (Excludes RESOLVED and CANCELLED by default)
router.get('/active', (req, res) => {
  try {
    const showAll = req.query.all === 'true';
    const query = showAll
      ? 'SELECT * FROM sos_alerts WHERE demo_only = ? ORDER BY created_at DESC'
      : "SELECT * FROM sos_alerts WHERE demo_only = ? AND status NOT IN ('RESOLVED', 'CANCELLED') ORDER BY created_at DESC";
    const rawAlerts = db.prepare(query).all(demoMode(req) ? 1 : 0);
    const alerts = rawAlerts.filter(a=>visible(req,a)).map((alert) => {
      const events=db.prepare('SELECT action,at,note,actor FROM safety_events WHERE subject=? ORDER BY id').all(alert.id);
      if(['RESOLVED','CANCELLED'].includes(alert.status)) return {id:alert.id,status:alert.status,created_at:alert.created_at,events:events.map(({action,at})=>({action,at}))};
      alert.events=req.staff.role==='officer'?events:events.map(({action,at})=>({action,at}));
      alert.updated=db.prepare('SELECT received_at FROM sos_locations WHERE sos_id=? ORDER BY id DESC LIMIT 1').get(alert.id)?.received_at || alert.created_at;
      let isoCreated = alert.created_at;
      if (isoCreated && !isoCreated.endsWith('Z') && !isoCreated.includes('T') && !isoCreated.includes('+')) {
        isoCreated = isoCreated.replace(' ', 'T') + 'Z';
      }
      return {
        ...alert,
        created_at: isoCreated,
      };
    });
    return res.json({ success: true, alerts });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

// POST /api/sos/trigger - Trigger 1-Touch SOS Distress Signal (Sends DB log + Twilio SMS & WhatsApp)
router.post('/trigger', async (req, res) => {
  if(process.env.SURAKSHA_PREVIEW==='1')return res.status(403).json({error:'Use the authenticated SOS control in preview.'});
  if (demoMode(req)) return res.status(403).json({ error: 'Demo accounts cannot send emergency alerts.' });
  const {
    user_id,
    user_name,
    latitude,
    longitude,
    location_name,
    target_phone,
    help_origin_location,
    help_origin_lat,
    help_origin_lng,
    transit_distance,
  } = req.body;

  if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180) return res.status(400).json({error:'Valid GPS required'});
  const targetUserId = user_id || 'Unidentified';

  // Deduplicate rapid double-taps from the same user within 4 seconds (using epoch math to avoid ISO 'T' vs ' ' string bug)
  try {
    const recent = db
      .prepare(
        "SELECT id,status FROM sos_alerts WHERE NOT EXISTS (SELECT 1 FROM sos_tracking t WHERE t.sos_id=sos_alerts.id) AND user_id = ? AND status = 'ACTIVE_DISPATCH' AND CAST(strftime('%s', created_at) AS INTEGER) >= (CAST(strftime('%s', 'now') AS INTEGER) - 4) ORDER BY created_at DESC LIMIT 1"
      )
      .get(targetUserId);

    if (recent) {
      return res.status(200).json({
        success: true,
        deduplicated: true,
        sosAlert: recent,
        message: 'Duplicate SOS trigger within 4s window merged.',
      });
    }
  } catch (dedupErr) {
    console.warn('[DB DEDUP CHECK]', dedupErr.message);
  }

  const nowIso = new Date().toISOString();
  const id = `SOS-${Date.now()}`;
  const alertRecord = {
    id,
    user_id: targetUserId,
    user_name: user_name || 'Unidentified',
    latitude,longitude,location_name:location_name||'Shared GPS location',
    help_origin_location:null,help_origin_lat:null,help_origin_lng:null,transit_distance:null,
    status:'ACTIVE_DISPATCH',assigned_unit:null,eta_seconds:null,
    created_at: nowIso,
  };

  try {
    const stmt = db.prepare(`
      INSERT INTO sos_alerts (id, user_id, user_name, latitude, longitude, location_name, help_origin_location, help_origin_lat, help_origin_lng, transit_distance, status, assigned_unit, eta_seconds, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    stmt.run(
      alertRecord.id,
      alertRecord.user_id,
      alertRecord.user_name,
      alertRecord.latitude,
      alertRecord.longitude,
      alertRecord.location_name,
      alertRecord.help_origin_location,
      alertRecord.help_origin_lat,
      alertRecord.help_origin_lng,
      alertRecord.transit_distance,
      alertRecord.status,
      alertRecord.assigned_unit,
      alertRecord.eta_seconds,
      alertRecord.created_at
    );

    // --- EMERGENCY DISPATCH (PARALLEL FAST DISPATCH VIA GREEN API & TWILIO) ---
    const fallbackSubscriber = getWhatsAppSubscribers()[0]?.phone || '';
    const linkedWaPhone = getWhatsAppGatewayStatus()?.linkedSenderPhone || '';
    const recipientPhone = target_phone || process.env.GREENAPI_PHONE || process.env.EMERGENCY_RECIPIENT_PHONE || fallbackSubscriber || linkedWaPhone || '';
    let acousticTriage = null;
    let screamPrediction = null;
    if (req.body.audio_base64 || req.body.wav_base64) {
      try {
        const wavBuf = Buffer.from(String(req.body.audio_base64 || req.body.wav_base64), 'base64');
        const pred = predictScreamFromWav(wavBuf);
        if (!pred.error) screamPrediction = pred;
      } catch (e) {
        console.warn('[SCREAM MODEL]', e.message);
      }
    }
    try {
      acousticTriage = await classifyAcousticDistressTelemetry({
        audioTranscript: req.body.voice_transcript || '',
        soundEventDescription: screamPrediction
          ? `Trained Scream Model: ${screamPrediction.threat_level} (${Math.round((screamPrediction.personal_voice_probability ?? screamPrediction.scream_probability) * 100)}%)`
          : (req.body.voice_transcript ? 'Mobile Voice SOS Trigger' : 'Mobile SOS Emergency Trigger'),
        decibelSpike: req.body.decibel_spike !== undefined ? Number(req.body.decibel_spike) : (screamPrediction?.is_scream ? 88 : 75),
        frequencyProfile: screamPrediction ? 'trained_scream_mlp' : 'mobile_mic_distress',
        durationSeconds: 3,
      });
    } catch (triageErr) {
      console.warn('[AGNES ACOUSTIC TRIAGE]', triageErr.message);
    }
    const effectiveThreatLevel = screamPrediction?.threat_level || acousticTriage?.threat_level || 'HIGH';
    const rawProb = screamPrediction ? (screamPrediction.personal_voice_probability ?? screamPrediction.scream_probability) : null;
    const aiScore = rawProb !== null
      ? Math.round(Math.max(30, Math.min(99, rawProb * 100)))
      : effectiveThreatLevel === 'CODE_RED_CRITICAL' ? 96
      : effectiveThreatLevel === 'HIGH' ? 82
      : effectiveThreatLevel === 'ELEVATED' ? 64
      : 40;
    const directive = acousticTriage?.tactical_directive || acousticTriage?.recommended_response || 'Dispatch QRT unit and verify caller safety.';
    const agnesContext = req.body.agnes_context || `Voice Threat: ${effectiveThreatLevel} (AI Score ${aiScore}/100)`;
    const triagePayload = JSON.stringify({
      threat_level: effectiveThreatLevel,
      ai_score: aiScore,
      directive,
    });
    try { db.prepare('UPDATE sos_alerts SET acoustic_triage = ? WHERE id = ?').run(triagePayload, alertRecord.id); } catch {}
    const safeHavenLine = agnesPlan?.student_guidance?.action || 'Proceed towards nearest Solar Blue-Light Station';
    const routeScore = agnesPlan?.metrics?.route_safety_score || 96;
    const routeLumens = agnesPlan?.metrics?.average_route_lumens || 125;

    const waBody = `🚨 *SURAKSHA EMERGENCY SOS DISTRESS ALERT* 🚨\n\n*Student:* ${alertRecord.user_name} (${alertRecord.user_id})\n*Distress Location:* ${alertRecord.location_name}\n*Assigned QRT:* ${alertRecord.assigned_unit}\n*Help Dispatched From:* ${alertRecord.help_origin_location}\n*Transit Distance:* ${alertRecord.transit_distance}\n*Agnes AI Safe Haven:* ${safeHavenLine}\n*Agnes Route Safety:* ${routeScore}/100 (${routeLumens} lm • 0 Darkspots)${agnesContext ? `\n*Agnes AI Triage:* ${agnesContext}` : ''}\n*GPS Live Map:* https://maps.google.com/?q=${alertRecord.latitude},${alertRecord.longitude}\n*Status:* QRT En Route (ETA ${alertRecord.eta_seconds}s)`;
    // Fire Green API & Twilio dispatches in parallel for instant sub-second response
    const greenApiPromise = sendGreenApiWhatsApp(waBody, recipientPhone);
    const twilioSmsPromise = (async () => {
      const client = getTwilioClient();
      const fromPhone = process.env.TWILIO_PHONE_NUMBER;
      const digitsOnly = String(recipientPhone || '').replace(/[^0-9]/g, '');
      const formattedTo = digitsOnly.length === 10 ? `+91${digitsOnly}` : digitsOnly ? `+${digitsOnly}` : '';
      if (client && fromPhone && formattedTo) {
        try {
          const smsBody = waBody;
          const smsResult = await client.messages.create({
            body: smsBody,
            from: fromPhone,
            to: formattedTo,
          });
          console.log('[TWILIO SMS SUCCESS]', smsResult.sid);
          return `SENT (SID: ${smsResult.sid})`;
        } catch (smsErr) {
          console.error('[TWILIO SMS ERROR]', smsErr.message);
          return `FAILED: ${smsErr.message}`;
        }
      }
      return 'SKIPPED (Missing Twilio credentials)';
    })();

    const [greenApiRes, smsStatus] = await Promise.all([greenApiPromise, twilioSmsPromise]);

    let whatsappStatus = 'SKIPPED';
    if (greenApiRes && greenApiRes.success) {
      whatsappStatus = `SENT via Green API (ID: ${greenApiRes.idMessage})`;
      console.log('[GREEN API WHATSAPP SUCCESS]', greenApiRes.idMessage);
    } else if (greenApiRes && !greenApiRes.success) {
      console.warn('[GREEN API WHATSAPP WARNING]', greenApiRes.error);
      whatsappStatus = `FAILED (Green API): ${greenApiRes.error}`;
    }

    return res.status(201).json({
      success: true,
      sosAlert: alertRecord,
      screamPrediction,
      acousticTriage,
      agnesGuidance: agnesPlan.student_guidance,
      agnesMetrics: agnesPlan.metrics,
      dispatchAlerts: {
        sms: smsStatus,
        whatsapp: whatsappStatus,

      },
    });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

// POST /api/sos/clear-all - Purge all past test SOS alerts
router.post('/clear-all', (req, res) => {
  try {
    return res.status(403).json({error:'Bulk deletion of emergency records is disabled.'});

  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

// GET /api/sos/:id/status - Public read-only status check for mobile app polling
router.get('/:id/status', (req, res) => {
  const { id } = req.params;
  try {
    const row = db.prepare('SELECT status FROM sos_alerts WHERE id = ?').get(id);
    if (!row) {
      return res.status(404).json({ error: 'SOS alert not found' });
    }
    return res.json({ status: row.status });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

// POST /api/sos/:id/acknowledge - Mark SOS alert as ACKNOWLEDGED
router.post('/:id/acknowledge', (req, res) => {
  const { id } = req.params;
  try {
    const info = db.prepare("UPDATE sos_alerts SET status = 'ACKNOWLEDGED' WHERE id = ? AND status = 'ACTIVE_DISPATCH'").run(id);
    if (!info.changes) {
      return res.status(404).json({ error: 'Active SOS alert not found' });
    }
    try { db.prepare('UPDATE qrt_assignments SET updated_at = CURRENT_TIMESTAMP WHERE emergency_id = ?').run(id); } catch {}
    record(id,req.staff.id,'acknowledged');
    return res.json({ success: true, status: 'ACKNOWLEDGED', message: `SOS ${id} marked as ACKNOWLEDGED.` });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

// POST /api/sos/:id/resolve - Mark SOS alert as resolved
router.post('/:id/resolve', (req, res) => {
  const { id } = req.params;
  try {
    const stmt = db.prepare("UPDATE sos_alerts SET status = 'RESOLVED' WHERE id = ? AND demo_only = ? AND status NOT IN ('CANCELLED','RESOLVED')");
    if (!stmt.run(id, demoMode(req) ? 1 : 0).changes) return res.status(404).json({ error: 'SOS alert not found.' });
    try { db.prepare('UPDATE qrt_assignments SET updated_at = CURRENT_TIMESTAMP WHERE emergency_id = ?').run(id); } catch {}
    void sendGreenApiWhatsApp('Suraksha SOS '+id+' resolved.');
    stopTracking(id,req.staff.id);
    return res.json({ success: true, message: `SOS ${id} marked as RESOLVED.` });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

// POST /api/sos/:id/cancel - Cancel SOS signal (false alarm)
router.post('/:id/cancel', (req, res) => {
  const { id } = req.params;
  try {
    const stmt = db.prepare("UPDATE sos_alerts SET status = 'CANCELLED' WHERE id = ? AND demo_only = ? AND status NOT IN ('CANCELLED','RESOLVED')");
    if (!stmt.run(id, demoMode(req) ? 1 : 0).changes) return res.status(404).json({ error: 'SOS alert not found.' });
    stopTracking(id,req.staff.id);
    return res.json({ success: true, message: `SOS ${id} cancelled.` });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

// POST /api/sos/test-whatsapp - Send immediate test verification message via Green API
router.post('/test-whatsapp', async (req, res) => {
  try {
    const { phone, name, id } = req.body;
    let phoneClean = (phone || process.env.GREENAPI_PHONE || '').replace(/[^0-9]/g, '');
    if (phoneClean.length === 10) {
      phoneClean = '91' + phoneClean;
    }
    const userName = (name && name.trim()) || 'Aanya Sharma';
    const userId = (id && id.trim()) || 'BMS-2026-8941';
    const testMessage = `🛡️ *SURAKSHA WHATSAPP EMERGENCY ALERT CONNECTED* 🛡️\n\n*Student:* ${userName} (${userId})\n*Emergency Mobile:* +${phoneClean}\n*Status:* ACTIVE & VERIFIED ✅\n\nWhenever an Emergency SOS signal is triggered (via 1-touch tap or Hands-Free Voice SOS *"Help"*), live GPS coordinates and tactical QRT rescue routes will automatically be broadcast to this chat.\n\n*Live Demo Map:* https://maps.google.com/?q=13.1332,77.5670\n*Timestamp:* ${new Date().toLocaleTimeString()} (IST)`;

    const result = await sendGreenApiWhatsApp(testMessage, phoneClean);
    return res.json({ success: !!result?.success, result });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
