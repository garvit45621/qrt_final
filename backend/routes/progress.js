import { dbGet, dbAll } from '../db/adapter.js';
import { isoTime, validFix } from '../services/rescuePlanner.js';

// Use the same campus and demo boundaries for HTTP snapshots and socket invalidations.
// A phone ID with no registered campus cannot establish permission to see a location.
const scope = `FROM sos_alerts s JOIN users owner ON owner.id=s.user_id
 JOIN users viewer ON viewer.id=?
 WHERE viewer.role='superadmin' AND viewer.disabled=0 AND viewer.registration_pending=0
 AND trim(viewer.college_name)<>'' AND lower(trim(owner.college_name))=lower(trim(viewer.college_name))
 AND s.demo_only=viewer.is_demo AND owner.is_demo=viewer.is_demo`;

export async function canObserve(adminId, id) {
  return !!(await dbGet('SELECT 1 ' + scope + ' AND s.id=?', [adminId, id]));
}

function decode(value, fallback) {
  try {
    return JSON.parse(value) ?? fallback;
  } catch {
    return fallback;
  }
}
function group(rows) {
  const byId = new Map();
  for (const row of rows) {
    if (!byId.has(row.subject)) byId.set(row.subject, []);
    byId.get(row.subject).push(row);
  }
  return byId;
}
function summarize(s, events, attempts) {
  const closed = ['CANCELLED', 'RESOLVED'].includes(s.status);
  const ack = events.find((e) => e.action === 'acknowledged');
  const queued = events.find((e) => e.action === 'security_alert');
  // Only the last attempt can advance the active branch. Keep old attempts for the audit trail.
  const last = attempts.at(-1);
  const rejected = last?.history.some((e) => e.status === 'rejected');
  const current = rejected ? null : last;
  const steps = {
    triggered: isoTime(s.created_at),
    security_alert: isoTime(queued?.at),
    acknowledged: isoTime(ack?.at),
  };
  for (const e of current?.history || []) {
    if (['assigned', 'accepted', 'en_route', 'arrived', 'resolved'].includes(e.status))
      steps[e.status] = isoTime(e.at);
  }
  if (current && !steps.assigned) steps.assigned = isoTime(current.created_at);
  if (closed) {
    const end = events.find((e) => e.action.toUpperCase() === s.status);
    steps[s.status.toLowerCase()] ||= isoTime(end?.at);
  }
  const status = closed
    ? s.status.toLowerCase()
    : rejected
      ? 'rejected'
      : current?.status || (ack ? 'acknowledged' : 'pending');
  const duration = Date.parse(steps.arrived) - Date.parse(steps.triggered);
  return {
    id: s.id,
    name: closed ? null : s.user_name,
    closed,
    status,
    steps,
    officer: last?.assigned_by || ack?.actor || null,
    responder: current?.responder_id || null,
    severity: events.some((e) => e.action === 'critical')
      ? 'Critical'
      : decode(s.acoustic_triage, {}).threat_level || 'Unrated',
    responseSeconds: duration >= 0 ? Math.round(duration / 1000) : null,
  };
}

async function detail(row, events, attempts, adminId) {
  const history = events.map((e) => ({ action: e.action.toLowerCase(), actor: e.actor, at: isoTime(e.at) }));
  const branches = attempts.map((a) => ({
    unit: a.responder_id,
    officer: a.assigned_by,
    at: isoTime(a.history[0]?.at || a.created_at),
    rejected: isoTime(a.history.find((e) => e.status === 'rejected')?.at),
  }));
  const result = { id: row.id, history, branches, location: null, plan: null };
  if (row.closed) return result;
  const [fix, plans] = await Promise.all([
    dbGet(
      'SELECT latitude,longitude,accuracy,received_at FROM sos_locations WHERE sos_id=? ORDER BY id DESC LIMIT 1',
      [row.id],
    ),
    dbAll(
      'SELECT id,created_by,plan_json,review_status,generated_at FROM rescue_plans WHERE sos_id=? ORDER BY generated_at DESC',
      [row.id],
    ),
  ]);
  // Recheck termination and authorization after reading sensitive data.
  const live = await dbGet('SELECT s.latitude,s.longitude,s.created_at,s.status ' + scope + ' AND s.id=?', [
    adminId,
    row.id,
  ]);
  if (!live || ['RESOLVED', 'CANCELLED'].includes(live.status)) return result;
  const gps = validFix(fix) ? fix : live;
  if (validFix(gps))
    result.location = {
      latitude: gps.latitude,
      longitude: gps.longitude,
      accuracy: gps.accuracy ?? null,
      received_at: isoTime(gps.received_at || live.created_at),
    };
  const generation = events.filter((e) => e.action === 'agnes_plan_generated').at(-1);
  const plan = plans.find((p) => generation?.note === 'Plan ' + p.id) || plans[0];
  if (plan) {
    const data = decode(plan.plan_json, {});
    const review = events
      .filter(
        (e) =>
          ['agnes_plan_accepted', 'agnes_plan_revised'].includes(e.action) &&
          e.note?.split(' · ')[0] === 'Plan ' + plan.id,
      )
      .at(-1);
    const routeId = review?.note.split(' · ')[1];
    const routes = data.routes || [];
    const chosen = routes.find((r) => r.id === routeId);
    const obsolete =
      attempts.length > 0 &&
      (!row.responder || Date.parse(data.generatedAt) < Date.parse(row.steps.assigned));
    const moved =
      data.location &&
      result.location &&
      (data.location.latitude !== result.location.latitude ||
        data.location.longitude !== result.location.longitude);
    result.plan = {
      id: plan.id,
      generatedAt: data.generatedAt || isoTime(plan.generated_at),
      reviewStatus: plan.review_status,
      reviewer: review?.actor,
      selected: chosen?.id,
      route: obsolete || moved ? null : chosen || routes[0] || null,
      hazards: data.hazards || [],
      origin: obsolete ? null : data.origin,
      obsolete: !!(obsolete || moved),
      provider: data.routeProvider,
    };
  }
  return result;
}

export async function progress(req, res) {
  res.set('Cache-Control', 'no-store');
  const admin = req.staff.id;
  if (req.query.id !== undefined && (typeof req.query.id !== 'string' || req.query.id.length > 120))
    return res.status(400).json({ error: 'Invalid incident ID.' });
  try {
    const [alerts, audit, records] = await Promise.all([
      dbAll(
        'SELECT s.id,s.user_name,s.status,s.created_at,s.acoustic_triage ' +
          scope +
          " ORDER BY CASE WHEN s.status IN ('RESOLVED','CANCELLED') THEN 1 ELSE 0 END,s.created_at DESC",
        [admin],
      ),
      dbAll(
        "SELECT subject,actor,action,at,CASE WHEN action LIKE 'agnes_plan_%' THEN note ELSE NULL END AS note FROM safety_events WHERE subject IN (SELECT s.id " +
          scope +
          ') ORDER BY id',
        [admin],
      ),
      dbAll(
        'SELECT emergency_id AS subject,assigned_by,responder_id,status,created_at,history_json FROM qrt_assignments WHERE emergency_id IN (SELECT s.id ' +
          scope +
          ')',
        [admin],
      ),
    ]);
    const events = group(audit);
    const attempts = group(
      records
        .map((a) => ({ ...a, history: decode(a.history_json, []) }))
        .sort(
          (a, b) =>
            Date.parse(a.history[0]?.at || isoTime(a.created_at)) -
              Date.parse(b.history[0]?.at || isoTime(b.created_at)) ||
            Number(a.status === 'rejected') * -1 + Number(b.status === 'rejected'),
        ),
    );
    const incidents = alerts.map((s) => summarize(s, events.get(s.id) || [], attempts.get(s.id) || []));
    const row = req.query.id ? incidents.find((r) => r.id === req.query.id) : incidents[0];
    if (req.query.id && !row) return res.status(404).json({ error: 'Incident unavailable.' });
    const selected = row
      ? await detail(row, events.get(row.id) || [], attempts.get(row.id) || [], admin)
      : null;
    res.json({ incidents, selected });
  } catch (error) {
    console.warn('Progress snapshot failed', error.message);
    res.status(500).json({ error: 'Unable to load response progress.' });
  }
}
