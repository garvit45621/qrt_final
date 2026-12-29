import express from 'express';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import db from '../db.js';
import { dbAll, dbGet, dbRun, dbTransaction } from '../db/adapter.js';
import { authenticateStaff, allowRoles } from '../security/staffAccess.js';
import { demoMode } from '../security/demoData.js';
import twilio from 'twilio';
import { classifyAcousticDistressTelemetry } from '../services/agnesService.js';
import { predictScreamFromWav } from '../services/screamDetectorService.js';
import { getWhatsAppGatewayStatus, getWhatsAppSubscribers, isBaileysConnected, sendUnlimitedWhatsApp } from '../services/whatsappBaileysService.js';
import { stopTracking, record, sameCampus, campus, notifyTracking } from '../services/sosTracking.js';

const router = express.Router();
db.exec('CREATE TABLE IF NOT EXISTS mobile_sos_sessions (sos_id TEXT PRIMARY KEY, token_hash TEXT NOT NULL)');

const gpsValid = (p) =>
  Number.isFinite(p?.latitude) &&
  Math.abs(p.latitude) <= 90 &&
  Number.isFinite(p?.longitude) &&
  Math.abs(p.longitude) <= 180 &&
  (p.accuracy == null || (Number.isFinite(p.accuracy) && p.accuracy >= 0));

async function mobileSession(req) {
  const token = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization || '')?.[1];
  const id = /^\/([^/]+)\//.exec(req.path)?.[1];
  const row = id ? await dbGet('SELECT token_hash FROM mobile_sos_sessions WHERE sos_id=?', [id]) : null;
  const stored = row?.token_hash;
  return !!(token && stored && timingSafeEqual(Buffer.from(createHash('sha256').update(token).digest('hex')), Buffer.from(stored)));
}

router.use(async (req, res, next) => {
  try {
    if (req.method !== 'GET' && (await demoMode(req))) {
      return res.status(403).json({ error: 'Demo accounts cannot change or send SOS alerts.' });
    }
    if (req.method === 'POST' && req.path === '/trigger') return next();
    if (req.method === 'GET' && /^\/[^/]+\/status$/.test(req.path)) return next();
    if (req.method === 'POST' && /^\/[^/]+\/(location|cancel)$/.test(req.path) && (await mobileSession(req))) {
      req.mobileSession = true;
      return next();
    }
    const roles =
      req.method === 'GET' && req.path === '/track-progress'
        ? ['superadmin', 'admin', 'officer']
        : (req.method === 'GET' && req.path === '/active') ||
          (req.method === 'POST' && (req.path.endsWith('/resolve') || req.path.endsWith('/acknowledge')))
        ? ['officer', 'qrt']
        : ['officer'];
    return authenticateStaff(req, res, () => allowRoles(...roles)(req, res, next));
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

async function visible(req, alert) {
  if (!alert || Boolean(alert.demo_only) !== (await demoMode(req))) return false;
  if (req.staff.role === 'qrt') {
    return Boolean(
      await dbGet(
        "SELECT 1 FROM qrt_assignments WHERE emergency_id=? AND responder_id=? AND status NOT IN ('resolved','rejected')",
        [alert.id, req.staff.id],
      ),
    );
  }
  const hasCollege = await dbGet('SELECT 1 FROM users WHERE id=? AND college_name IS NOT NULL', [alert.user_id]);
  return !hasCollege || (await sameCampus(alert.user_id, req.staff.id));
}

router.param('id', async (req, res, next, id) => {
  try {
    if (
      req.staff?.role === 'qrt' &&
      req.method === 'POST' &&
      !req.path.endsWith('/resolve') &&
      !req.path.endsWith('/acknowledge') &&
      !req.path.endsWith('/events')
    ) {
      return res.status(403).json({ error: 'Use assignment status transitions.' });
    }
    if (req.staff) {
      const alert = await dbGet('SELECT * FROM sos_alerts WHERE id=?', [id]);
      if (req.method === 'POST' && req.path.endsWith('/resolve') && req.staff.role === 'qrt') {
        const assigned = await dbGet('SELECT 1 FROM qrt_assignments WHERE emergency_id=? AND responder_id=?', [id, req.staff.id]);
        if (!alert || Boolean(alert.demo_only) !== (await demoMode(req)) || !assigned) {
          return res.status(404).json({ error: 'Alert unavailable' });
        }
      } else if (!(await visible(req, alert))) {
        return res.status(404).json({ error: 'Alert unavailable' });
      }
    }
    next();
  } catch (err) {
    next(err);
  }
});

router.post('/:id/location', async (req, res) => {
  if (!req.mobileSession) return res.status(403).json({ error: 'Mobile SOS session required' });
  if (!gpsValid(req.body)) return res.status(400).json({ error: 'Valid GPS coordinates required' });
  const alert = await dbGet("SELECT user_id FROM sos_alerts WHERE id=? AND status NOT IN ('RESOLVED','CANCELLED') AND demo_only=0", [req.params.id]);
  if (!alert) return res.status(404).json({ error: 'Active SOS not found' });
  await dbTransaction(async (tx) => {
    await tx.run('INSERT INTO sos_locations (sos_id,user_id,latitude,longitude,accuracy) VALUES (?,?,?,?,?)', [
      req.params.id,
      alert.user_id,
      req.body.latitude,
      req.body.longitude,
      req.body.accuracy ?? null,
    ]);
    await tx.run("UPDATE sos_alerts SET latitude=?, longitude=?, location_name='Shared GPS location' WHERE id=?", [
      req.body.latitude,
      req.body.longitude,
      req.params.id,
    ]);
  });
  void notifyTracking(req.params.id);
  res.json({ success: true });
});

router.post('/:id/events', allowRoles('officer', 'qrt'), async (req, res) => {
  const { action, note } = req.body;
  if (!['note', 'critical'].includes(action) || typeof note !== 'string' || !note.trim() || note.length > 1000) {
    return res.status(400).json({ error: 'Provide a note up to 1000 characters.' });
  }
  await record(req.params.id, req.staff.id, action, note.trim());
  res.json({ success: true });
});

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

export async function sendGreenApiWhatsApp(messageBody, targetPhone) {
  if (process.env.SURAKSHA_PREVIEW === '1') return { success: false, error: 'Preview messaging disabled' };
  const fallbackSubscriber = (await getWhatsAppSubscribers())[0]?.phone || '';
  const linkedWaPhone = getWhatsAppGatewayStatus()?.linkedSenderPhone || '';
  const effectiveTarget = targetPhone || process.env.GREENAPI_PHONE || process.env.EMERGENCY_RECIPIENT_PHONE || fallbackSubscriber || linkedWaPhone || '';
  if (!effectiveTarget.replace(/[^0-9]/g, '')) {
    return { success: false, error: 'No recipient WhatsApp number configured.' };
  }

  if (isBaileysConnected()) {
    const baileysRes = await sendUnlimitedWhatsApp(effectiveTarget, messageBody);
    if (baileysRes.success) return baileysRes;
    console.warn('[BAILEYS FALLBACK WARNING]', baileysRes.error);
  }

  const idInstance = process.env.GREENAPI_ID_INSTANCE;
  const apiTokenInstance = process.env.GREENAPI_API_TOKEN_INSTANCE;
  if (!idInstance || !apiTokenInstance) {
    return {
      success: false,
      error: 'Sender WhatsApp gateway not linked yet. Click "Link Unlimited Free Sender (Phone Code)" inside the WhatsApp modal once.',
    };
  }

  let phoneClean = effectiveTarget.replace(/[^0-9]/g, '');
  if (phoneClean.length === 10) phoneClean = '91' + phoneClean;
  const host = idInstance.startsWith('7107') ? '7107.api.greenapi.com' : 'api.green-api.com';
  const url = `https://${host}/waInstance${idInstance}/sendMessage/${apiTokenInstance}`;

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chatId: `${phoneClean}@c.us`, message: messageBody }),
    });
    const data = await response.json();
    if (data && data.idMessage) return { success: true, idMessage: data.idMessage, provider: 'green_api' };
    return { success: false, error: JSON.stringify(data) };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

router.get('/active', async (req, res) => {
  try {
    const showAll = req.query.all === 'true';
    const statusClause = showAll ? '' : "AND s.status NOT IN ('RESOLVED', 'CANCELLED')";
    const isDemo = (await demoMode(req)) ? 1 : 0;

    let rawAlerts;
    if (req.staff.role === 'qrt') {
      rawAlerts = await dbAll(
        `SELECT s.* FROM sos_alerts s
         WHERE s.demo_only = ? ${statusClause}
           AND EXISTS (
             SELECT 1 FROM qrt_assignments qa
             WHERE qa.emergency_id = s.id AND qa.responder_id = ? AND qa.status NOT IN ('resolved','rejected')
           )
         ORDER BY s.created_at DESC`,
        [isDemo, req.staff.id],
      );
    } else {
      const staffCampus = await campus(req.staff.id);
      rawAlerts = await dbAll(
        `SELECT s.* FROM sos_alerts s
         LEFT JOIN users u ON u.id = s.user_id
         WHERE s.demo_only = ? ${statusClause}
           AND (u.college_name IS NULL OR lower(trim(u.college_name)) = ?)
         ORDER BY s.created_at DESC`,
        [isDemo, staffCampus],
      );
    }

    if (rawAlerts.length === 0) {
      return res.json({ success: true, alerts: [] });
    }

    const ids = rawAlerts.map((a) => a.id);
    const placeholders = ids.map(() => '?').join(',');
    const [allEvents, allLocations] = await Promise.all([
      dbAll(`SELECT subject,action,at,note,actor FROM safety_events WHERE subject IN (${placeholders}) ORDER BY id`, ids),
      dbAll(`SELECT sos_id,latitude,longitude,accuracy,received_at FROM sos_locations WHERE sos_id IN (${placeholders}) ORDER BY id DESC`, ids),
    ]);

    const eventsBySos = new Map();
    for (const ev of allEvents) {
      if (!eventsBySos.has(ev.subject)) eventsBySos.set(ev.subject, []);
      eventsBySos.get(ev.subject).push({ action: ev.action, at: ev.at, note: ev.note, actor: ev.actor });
    }
    const latestLocBySos = new Map();
    for (const loc of allLocations) {
      if (!latestLocBySos.has(loc.sos_id)) latestLocBySos.set(loc.sos_id, loc);
    }

    const alerts = rawAlerts.map((alert) => {
      const events = eventsBySos.get(alert.id) || [];
      if (['RESOLVED', 'CANCELLED'].includes(alert.status)) {
        return { id: alert.id, status: alert.status, created_at: alert.created_at, events: events.map(({ action, at }) => ({ action, at })) };
      }
      alert.events = req.staff.role === 'officer' ? events : events.map(({ action, at }) => ({ action, at }));
      const latest = latestLocBySos.get(alert.id);
      alert.updated = latest?.received_at || (Number.isFinite(alert.latitude) && Number.isFinite(alert.longitude) ? alert.created_at : null);
      alert.accuracy = latest?.accuracy ?? null;
      if (latest) {
        alert.latitude = latest.latitude;
        alert.longitude = latest.longitude;
      }
      let isoCreated = alert.created_at;
      if (isoCreated instanceof Date) isoCreated = isoCreated.toISOString();
      else if (typeof isoCreated === 'string' && !isoCreated.endsWith('Z') && !isoCreated.includes('T') && !isoCreated.includes('+')) {
        isoCreated = isoCreated.replace(' ', 'T') + 'Z';
      }
      return { ...alert, created_at: isoCreated };
    });
    return res.json({ success: true, alerts });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

router.get('/track-progress', async (req, res) => {
  try {
    const isDemo = (await demoMode(req)) ? 1 : 0;
    const staffCampus = await campus(req.staff.id);
    const [rawAlerts, hazards] = await Promise.all([
      dbAll(
        `SELECT s.* FROM sos_alerts s
         LEFT JOIN users u ON u.id = s.user_id
         WHERE s.demo_only = ?
           AND (u.college_name IS NULL OR lower(trim(u.college_name)) = ?)
         ORDER BY s.created_at DESC
         LIMIT 100`,
        [isDemo, staffCampus],
      ),
      dbAll(
        "SELECT id, title, location, latitude, longitude, severity FROM dark_spots WHERE status != 'Resolved' AND demo_only = ? AND (campus IS NULL OR campus = ?)",
        [isDemo, staffCampus],
      ),
    ]);

    const mappedHazards = hazards
      .filter((h) => h.latitude != null && h.longitude != null && Number.isFinite(Number(h.latitude)) && Number.isFinite(Number(h.longitude)))
      .map((h) => ({
        id: h.id,
        title: h.title,
        location: h.location,
        latitude: Number(h.latitude),
        longitude: Number(h.longitude),
        severity: h.severity,
      }));

    if (rawAlerts.length === 0) {
      return res.json({
        success: true,
        overview: {
          activeSosCount: 0,
          pendingAcknowledgement: 0,
          awaitingAssignment: 0,
          respondersEnRoute: 0,
          resolvedCount: 0,
          cancelledCount: 0,
          avgResponseSeconds: null,
        },
        hazards: mappedHazards,
        incidents: [],
      });
    }

    const ids = rawAlerts.map((a) => a.id);
    const placeholders = ids.map(() => '?').join(',');
    const [allEvents, allLocations, allAssignments] = await Promise.all([
      dbAll(`SELECT subject,action,at,note,actor FROM safety_events WHERE subject IN (${placeholders}) ORDER BY id`, ids),
      dbAll(`SELECT sos_id,latitude,longitude,accuracy,received_at FROM sos_locations WHERE sos_id IN (${placeholders}) ORDER BY id DESC`, ids),
      dbAll(`SELECT id,emergency_id,responder_id,assigned_by,status,history_json,created_at,updated_at FROM qrt_assignments WHERE emergency_id IN (${placeholders}) ORDER BY created_at ASC`, ids),
    ]);

    const eventsBySos = new Map();
    for (const ev of allEvents) {
      if (!eventsBySos.has(ev.subject)) eventsBySos.set(ev.subject, []);
      eventsBySos.get(ev.subject).push({ action: ev.action, at: ev.at, note: ev.note, actor: ev.actor });
    }

    const latestLocBySos = new Map();
    for (const loc of allLocations) {
      if (!latestLocBySos.has(loc.sos_id)) latestLocBySos.set(loc.sos_id, loc);
    }

    const assignmentsBySos = new Map();
    for (const a of allAssignments) {
      if (!assignmentsBySos.has(a.emergency_id)) assignmentsBySos.set(a.emergency_id, []);
      let history = [];
      try { history = JSON.parse(a.history_json || '[]'); } catch {}
      assignmentsBySos.get(a.emergency_id).push({
        id: a.id,
        responder_id: a.responder_id,
        assigned_by: a.assigned_by,
        status: a.status,
        history,
        created_at: a.created_at,
        updated_at: a.updated_at,
      });
    }

    const toIso = (v) => {
      if (!v) return null;
      if (v instanceof Date) return v.toISOString();
      const s = String(v);
      return !s.endsWith('Z') && !s.includes('T') && !s.includes('+') ? s.replace(' ', 'T') + 'Z' : s;
    };

    let activeSosCount = 0;
    let pendingAcknowledgement = 0;
    let awaitingAssignment = 0;
    let respondersEnRoute = 0;
    let resolvedCount = 0;
    let cancelledCount = 0;
    const responseDurations = [];

    const incidents = rawAlerts.map((alert) => {
      const events = eventsBySos.get(alert.id) || [];
      const asgs = assignmentsBySos.get(alert.id) || [];
      const activeAsg = asgs.find((a) => !['rejected', 'resolved'].includes(a.status)) || asgs[asgs.length - 1] || null;
      const closed = ['RESOLVED', 'CANCELLED'].includes(alert.status);
      const latestLoc = closed ? null : latestLocBySos.get(alert.id);
      const createdIso = toIso(alert.created_at);

      if (alert.status === 'RESOLVED') resolvedCount++;
      else if (alert.status === 'CANCELLED') cancelledCount++;
      else {
        activeSosCount++;
        if (alert.status === 'ACTIVE_DISPATCH') pendingAcknowledgement++;
        if (!activeAsg || ['rejected'].includes(activeAsg.status)) awaitingAssignment++;
        if (alert.status === 'RESPONDER_ON_THE_WAY' || ['en_route', 'arrived'].includes(activeAsg?.status)) {
          respondersEnRoute++;
        }
      }

      const findEventAt = (action) => toIso(events.find((e) => String(e.action).toLowerCase() === action.toLowerCase())?.at);
      const findAsgHistoryAt = (st) => {
        for (let i = asgs.length - 1; i >= 0; i--) {
          const hit = asgs[i].history.find((h) => h.status === st);
          if (hit?.at) return toIso(hit.at);
        }
        return null;
      };

      const statusOrder = ['assigned', 'accepted', 'en_route', 'arrived', 'resolved'];
      const activeIdx = activeAsg ? statusOrder.indexOf(activeAsg.status) : -1;
      const asgFallbackAt = toIso(activeAsg?.updated_at) || toIso(activeAsg?.created_at);

      const ackAt =
        findEventAt('acknowledged') ||
        (alert.status !== 'ACTIVE_DISPATCH' ? findAsgHistoryAt('assigned') || createdIso : null);
      const assignedAt = findAsgHistoryAt('assigned') || findEventAt('assigned') || (activeIdx >= 0 ? toIso(activeAsg?.created_at) : null);
      const acceptedAt = findAsgHistoryAt('accepted') || findEventAt('accepted') || (activeIdx >= 1 ? asgFallbackAt : null);
      const enRouteAt = findAsgHistoryAt('en_route') || findEventAt('en_route') || (activeIdx >= 2 ? asgFallbackAt : null);
      const arrivedAt = findAsgHistoryAt('arrived') || findEventAt('arrived') || (activeIdx >= 3 ? asgFallbackAt : null);
      const resolvedAt = alert.status === 'RESOLVED' ? (findAsgHistoryAt('resolved') || findEventAt('RESOLVED') || asgFallbackAt || createdIso) : null;
      const cancelledAt = alert.status === 'CANCELLED' ? (findEventAt('CANCELLED') || asgFallbackAt || createdIso) : null;
      const agnesAt = findEventAt('agnes_plan_generated');
      const reassigned = asgs.length > 1 || asgs.some((a) => a.status === 'rejected');

      const endTs = Date.parse(arrivedAt || resolvedAt || '');
      const startTs = Date.parse(createdIso || '');
      if (Number.isFinite(endTs) && Number.isFinite(startTs) && endTs >= startTs) {
        responseDurations.push((endTs - startTs) / 1000);
      }

      return {
        id: alert.id,
        user_id: alert.user_id,
        user_name: alert.user_name,
        status: alert.status,
        acoustic_triage: alert.acoustic_triage || null,
        created_at: createdIso,
        updated: closed ? null : toIso(latestLoc?.received_at) || createdIso,
        latitude: closed ? null : latestLoc?.latitude ?? (Number.isFinite(Number(alert.latitude)) ? Number(alert.latitude) : null),
        longitude: closed ? null : latestLoc?.longitude ?? (Number.isFinite(Number(alert.longitude)) ? Number(alert.longitude) : null),
        location_name: closed ? 'Location hidden' : alert.location_name || 'Campus',
        accuracy: closed ? null : latestLoc?.accuracy ?? null,
        assigned_unit: activeAsg?.responder_id || alert.assigned_unit || null,
        assigned_by: activeAsg?.assigned_by || null,
        assignment_status: activeAsg?.status || null,
        eta_seconds: alert.eta_seconds ?? null,
        reassigned,
        assignments: asgs.map((a) => ({
          id: a.id,
          responder_id: a.responder_id,
          assigned_by: a.assigned_by,
          status: a.status,
          created_at: toIso(a.created_at),
          updated_at: toIso(a.updated_at),
        })),
        agnes: {
          generatedAt: agnesAt,
          status: agnesAt ? 'generated' : 'not_generated',
        },
        stages: {
          studentSos: createdIso,
          securityAlert: createdIso,
          acknowledged: ackAt,
          qrtAssigned: assignedAt,
          accepted: acceptedAt,
          enRoute: enRouteAt,
          arrived: arrivedAt,
          resolved: resolvedAt,
          cancelled: cancelledAt,
        },
        events: events.map((e) => ({ ...e, at: toIso(e.at) })),
      };
    });

    const avgResponseSeconds = responseDurations.length
      ? Math.round(responseDurations.reduce((sum, s) => sum + s, 0) / responseDurations.length)
      : null;

    return res.json({
      success: true,
      overview: {
        activeSosCount,
        pendingAcknowledgement,
        awaitingAssignment,
        respondersEnRoute,
        resolvedCount,
        cancelledCount,
        avgResponseSeconds,
      },
      hazards: mappedHazards,
      incidents,
    });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

router.post('/trigger', async (req, res) => {
  if (process.env.SURAKSHA_PREVIEW === '1') return res.status(403).json({ error: 'Use the authenticated SOS control in preview.' });
  if (await demoMode(req)) return res.status(403).json({ error: 'Demo accounts cannot send emergency alerts.' });
  const { user_id, user_name, latitude, longitude, target_phone } = req.body;
  const hasGps = latitude != null || longitude != null;
  if (hasGps && !gpsValid({ latitude, longitude, accuracy: req.body.accuracy })) return res.status(400).json({ error: 'Valid GPS required' });
  const targetUserId = user_id || 'Unidentified';

  const nowIso = new Date().toISOString();
  const id = `SOS-${randomUUID()}`;
  const trackingToken = randomBytes(32).toString('hex');
  const alertRecord = {
    id,
    user_id: targetUserId,
    user_name: user_name || 'Unidentified',
    latitude: hasGps ? latitude : null,
    longitude: hasGps ? longitude : null,
    location_name: hasGps ? 'Shared GPS location' : 'Location unavailable',
    help_origin_location: null,
    help_origin_lat: null,
    help_origin_lng: null,
    transit_distance: null,
    status: 'ACTIVE_DISPATCH',
    assigned_unit: null,
    eta_seconds: null,
    created_at: nowIso,
  };

  try {
    const hasVoiceInput = Boolean(
      req.body.audio_base64 ||
      req.body.wav_base64 ||
      (req.body.voice_transcript && String(req.body.voice_transcript).trim()),
    );
    let acousticTriage = null;
    let screamPrediction = null;
    let triagePayload = null;
    let agnesContext = req.body.agnes_context || '';

    if (hasVoiceInput) {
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
        acousticTriage = await Promise.race([
          classifyAcousticDistressTelemetry({
            audioTranscript: req.body.voice_transcript || '',
            soundEventDescription: screamPrediction
              ? `Trained Scream Model: ${screamPrediction.threat_level} (${Math.round((screamPrediction.personal_voice_probability ?? screamPrediction.scream_probability) * 100)}%)`
              : 'Mobile Voice SOS Trigger',
            decibelSpike: req.body.decibel_spike !== undefined ? Number(req.body.decibel_spike) : (screamPrediction?.is_scream ? 88 : 75),
            frequencyProfile: screamPrediction ? 'trained_scream_mlp' : 'mobile_mic_distress',
            durationSeconds: 3,
          }),
          new Promise((resolve) => setTimeout(() => resolve(null), 1500)),
        ]);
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
      agnesContext = req.body.agnes_context || `Voice Threat: ${effectiveThreatLevel} (AI Score ${aiScore}/100)`;
      triagePayload = JSON.stringify({ threat_level: effectiveThreatLevel, ai_score: aiScore, directive });
    }

    await Promise.all([
      dbRun(
        `INSERT INTO sos_alerts (id, user_id, user_name, latitude, longitude, location_name, help_origin_location, help_origin_lat, help_origin_lng, transit_distance, status, assigned_unit, eta_seconds, acoustic_triage, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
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
          triagePayload,
          alertRecord.created_at,
        ],
      ),
      dbRun('INSERT INTO mobile_sos_sessions (sos_id,token_hash) VALUES (?,?)', [
        id,
        createHash('sha256').update(trackingToken).digest('hex'),
      ]),
      hasGps
        ? dbRun('INSERT INTO sos_locations (sos_id,user_id,latitude,longitude,accuracy) VALUES (?,?,?,?,?)', [
            id,
            targetUserId,
            latitude,
            longitude,
            req.body.accuracy ?? null,
          ])
        : Promise.resolve(),
    ]);

    await record(id, targetUserId, 'triggered');
    void notifyTracking(id);

    const linkedWaPhone = getWhatsAppGatewayStatus()?.linkedSenderPhone || '';
    const recipientPhone = target_phone || process.env.GREENAPI_PHONE || process.env.EMERGENCY_RECIPIENT_PHONE || linkedWaPhone || '';
    const waBody = `🚨 *SURAKSHA EMERGENCY SOS DISTRESS ALERT* 🚨\n\n*Student:* ${alertRecord.user_name} (${alertRecord.user_id})\n*Distress Location:* ${alertRecord.location_name}${agnesContext ? `\n*Acoustic triage:* ${agnesContext}` : ''}${hasGps ? `\n*GPS Map:* https://maps.google.com/?q=${alertRecord.latitude},${alertRecord.longitude}` : ''}\n*Status:* Awaiting security acknowledgement`;

    // Dispatch WhatsApp & Twilio SMS asynchronously so the SOS button responds immediately
    void (async () => {
      const target = recipientPhone || (await getWhatsAppSubscribers())[0]?.phone || '';
      const greenApiPromise = sendGreenApiWhatsApp(waBody, target);
      const twilioSmsPromise = (async () => {
        const client = getTwilioClient();
        const fromPhone = process.env.TWILIO_PHONE_NUMBER;
        const digitsOnly = String(target || '').replace(/[^0-9]/g, '');
        const formattedTo = digitsOnly.length === 10 ? `+91${digitsOnly}` : digitsOnly ? `+${digitsOnly}` : '';
        if (client && fromPhone && formattedTo) {
          try {
            const smsResult = await client.messages.create({ body: waBody, from: fromPhone, to: formattedTo });
            console.log('[TWILIO SMS SUCCESS]', smsResult.sid);
          } catch (smsErr) {
            console.error('[TWILIO SMS ERROR]', smsErr.message);
          }
        }
      })();
      const [greenApiRes] = await Promise.all([greenApiPromise, twilioSmsPromise]);
      if (greenApiRes?.success) console.log('[GREEN API WHATSAPP SUCCESS]', greenApiRes.idMessage);
      else if (greenApiRes && !greenApiRes.success) console.warn('[GREEN API WHATSAPP WARNING]', greenApiRes.error);
    })();

    return res.status(201).json({
      success: true,
      sosAlert: alertRecord,
      trackingToken,
      screamPrediction,
      acousticTriage,
      agnesGuidance: null,
      agnesMetrics: null,
      dispatchAlerts: { sms: 'DISPATCHING', whatsapp: 'DISPATCHING' },
    });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

router.post('/clear-all', (_req, res) => {
  return res.status(403).json({ error: 'Bulk deletion of emergency records is disabled.' });
});

router.get('/:id/status', async (req, res) => {
  const { id } = req.params;
  try {
    const row = await dbGet('SELECT status FROM sos_alerts WHERE id = ?', [id]);
    if (!row) return res.status(404).json({ error: 'SOS alert not found' });
    return res.json({ status: row.status });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

router.post('/:id/acknowledge', async (req, res) => {
  const { id } = req.params;
  try {
    const info = await dbRun("UPDATE sos_alerts SET status = 'ACKNOWLEDGED' WHERE id = ? AND status = 'ACTIVE_DISPATCH'", [id]);
    if (!info.changes) return res.status(404).json({ error: 'Active SOS alert not found' });
    try { await dbRun('UPDATE qrt_assignments SET updated_at = CURRENT_TIMESTAMP WHERE emergency_id = ?', [id]); } catch {}
    await record(id, req.staff.id, 'acknowledged');
    void notifyTracking(id);
    return res.json({ success: true, status: 'ACKNOWLEDGED', message: `SOS ${id} marked as ACKNOWLEDGED.` });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

router.post('/:id/resolve', async (req, res) => {
  const { id } = req.params;
  try {
    const isDemo = (await demoMode(req)) ? 1 : 0;
    const existing = await dbGet('SELECT status FROM sos_alerts WHERE id = ? AND demo_only = ?', [id, isDemo]);
    if (!existing) return res.status(404).json({ error: 'SOS alert not found.' });
    if (existing.status === 'CANCELLED') return res.status(409).json({ error: 'SOS was cancelled by the student.' });

    if (existing.status !== 'RESOLVED') {
      await dbRun(
        "UPDATE sos_alerts SET status = 'RESOLVED' WHERE id = ? AND demo_only = ? AND status NOT IN ('CANCELLED','RESOLVED')",
        [id, isDemo],
      );
      await record(id, req.staff.id, 'RESOLVED');
      void sendGreenApiWhatsApp('Suraksha SOS ' + id + ' resolved.');
    }
    try {
      await dbRun("UPDATE qrt_assignments SET status = 'resolved', updated_at = CURRENT_TIMESTAMP WHERE emergency_id = ? AND status NOT IN ('resolved', 'rejected')", [id]);
      await dbRun("UPDATE incidents SET status = 'Resolved', status_step = 5 WHERE id = ?", [id]);
    } catch {}
    await stopTracking(id, req.staff.id);
    void notifyTracking(id);
    return res.json({ success: true, message: `SOS ${id} marked as RESOLVED.` });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

router.post('/:id/cancel', async (req, res) => {
  const { id } = req.params;
  try {
    const isDemo = (await demoMode(req)) ? 1 : 0;
    const info = await dbRun(
      "UPDATE sos_alerts SET status = 'CANCELLED' WHERE id = ? AND demo_only = ? AND status NOT IN ('CANCELLED','RESOLVED')",
      [id, isDemo],
    );
    if (!info.changes) return res.status(404).json({ error: 'SOS alert not found.' });
    try {
      await dbRun("UPDATE qrt_assignments SET status = 'rejected', updated_at = CURRENT_TIMESTAMP WHERE emergency_id = ? AND status NOT IN ('resolved', 'rejected')", [id]);
    } catch {}
    await stopTracking(id, req.staff?.id || id);
    void notifyTracking(id);
    return res.json({ success: true, message: `SOS ${id} cancelled.` });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

router.post('/test-whatsapp', async (req, res) => {
  try {
    const { phone, name, id } = req.body;
    let phoneClean = (phone || process.env.GREENAPI_PHONE || '').replace(/[^0-9]/g, '');
    if (phoneClean.length === 10) phoneClean = '91' + phoneClean;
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
