import express from "express";
import { randomUUID } from "node:crypto";
import db from "../db.js";
import { dbAll, dbGet, dbRun, dbTransaction } from "../db/adapter.js";
import { isPostgresConfigured } from "../db/postgres.js";
import { authenticateStaff, allowRoles } from "../security/staffAccess.js";
import { campus, sameCampus, notifyTracking } from "../services/sosTracking.js";
import {
  generateLiveRescuePlan,
  validFix,
  isoTime,
  routingConfig,
} from "../services/rescuePlanner.js";
import { adviseAssignedRescue } from "../services/agnesService.js";

db.exec(`CREATE TABLE IF NOT EXISTS rescue_plans (
  id TEXT PRIMARY KEY, sos_id TEXT NOT NULL, created_by TEXT NOT NULL, plan_json TEXT NOT NULL,
  review_status TEXT NOT NULL DEFAULT 'pending', generated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS campus_waypoints (
  id TEXT PRIMARY KEY, campus TEXT NOT NULL, name TEXT NOT NULL, latitude REAL NOT NULL,
  longitude REAL NOT NULL, kind TEXT NOT NULL, lumens REAL, verified INTEGER NOT NULL DEFAULT 0
);`);

const fail = (status, message) => Object.assign(new Error(message), { status });
export async function rescueAccess(user, sosId) {
  const account = await dbGet(
    "SELECT role,disabled,registration_pending,is_demo FROM users WHERE id=?",
    [user.id],
  );
  if (
    !account ||
    account.role !== user.role ||
    account.disabled ||
    account.registration_pending ||
    account.is_demo
  )
    throw fail(403, "An approved staff account is required.");
  const incident = await dbGet(
    "SELECT * FROM sos_alerts WHERE id=? AND status NOT IN ('RESOLVED','CANCELLED') AND demo_only=0",
    [sosId],
  );
  if (!incident) throw fail(404, "Active assigned SOS unavailable.");
  if (user.role === "qrt") {
    if (
      !(await dbGet(
        "SELECT 1 FROM qrt_assignments WHERE emergency_id=? AND responder_id=? AND status IN ('assigned','accepted','en_route','arrived')",
        [sosId, user.id],
      ))
    )
      throw fail(404, "Active assigned SOS unavailable.");
  } else if (!(await sameCampus(incident.user_id, user.id)))
    throw fail(404, "Active SOS unavailable in your campus.");
  return incident;
}
const sendError = (res, error) =>
  res.status(error.status || 500).json({
    error: error.status
      ? error.message
      : "Unable to load the rescue plan. Try again.",
  });

export function createRescuePlansRouter({
  generate = generateLiveRescuePlan,
  advice = adviseAssignedRescue,
} = {}) {
  const router = express.Router();
  router.use(
    "/rescue-plan",
    authenticateStaff,
    allowRoles("officer", "qrt", "superadmin"),
  );
  router.get("/rescue-plan/config", async (req, res) => {
    res.json({
      routingProvider: new URL(routingConfig().url).host,
      routeMode: routingConfig().mode,
      aiConfigured: Boolean(
        process.env.AGNES_API_KEY &&
        process.env.AGNES_API_KEY !== "your-agnes-api-key-here",
      ),
    });
  });
  router.post("/rescue-plan", async (req, res) => {
    try {
      if (typeof req.body.sosId !== "string" || req.body.sosId.length > 120)
        throw fail(400, "Choose an SOS.");
      const incident = await rescueAccess(req.staff, req.body.sosId);
      if (
        req.body.origin != null &&
        (!validFix(req.body.origin) ||
          (req.body.origin.accuracy != null &&
            (!Number.isFinite(req.body.origin.accuracy) ||
              req.body.origin.accuracy < 0)))
      )
        throw fail(400, "Invalid responder GPS.");
      const latest = await dbGet(
        "SELECT latitude,longitude,accuracy,received_at FROM sos_locations WHERE sos_id=? ORDER BY id DESC LIMIT 1",
        [incident.id],
      );
      const location =
        latest ||
        (validFix(incident)
          ? {
              latitude: incident.latitude,
              longitude: incident.longitude,
              accuracy: null,
              received_at: isoTime(incident.created_at),
            }
          : null);
      const college = await campus(req.staff.id);
      const hazards = await dbAll(
        "SELECT id,title,location,latitude,longitude,severity,lumens FROM dark_spots WHERE lower(status)!='resolved' AND demo_only=0 AND (campus IS NULL OR lower(trim(campus))=?)",
        [college],
      );
      const safeZones = await dbAll(
        "SELECT id,name,latitude,longitude,kind,lumens FROM campus_waypoints WHERE lower(trim(campus))=? AND verified=1",
        [college],
      );
      const availableResponders = await dbAll(
        "SELECT u.id,u.name FROM users u WHERE u.role='qrt' AND u.disabled=0 AND u.registration_pending=0 AND u.is_demo=0 AND lower(trim(COALESCE(u.college_name,'')))=? AND NOT EXISTS (SELECT 1 FROM qrt_assignments a WHERE a.responder_id=u.id AND a.status NOT IN ('resolved','rejected'))",
        [college],
      );
      const critical = await dbGet(
        "SELECT 1 FROM safety_events WHERE subject=? AND action='critical'",
        [incident.id],
      );
      let triage = null;
      try {
        triage = JSON.parse(incident.acoustic_triage || "null");
      } catch {
        /* historical text has no structured severity */
      }
      const severity = critical
        ? "Critical · officer escalation"
        : triage?.threat_level
          ? `${String(triage.threat_level).slice(0, 60)} · acoustic estimate`
          : "SOS · severity unconfirmed";
      const plan = await generate(
        {
          incident,
          location,
          snapshot: !latest,
          origin: req.body.origin || null,
          hazards,
          safeZones,
          availableResponders,
          severity,
          routingConsent: req.body.routingConsent === true,
          aiConsent: req.body.aiConsent === true,
        },
        { advice },
      );
      // Long-running routing/AI requests must not expose an incident that ended or was reassigned.
      await rescueAccess(req.staff, incident.id);
      const id = randomUUID();
      await dbTransaction(async (tx) => {
        const active = await tx.get(
          "SELECT status FROM sos_alerts WHERE id=?" +
            (isPostgresConfigured() ? " FOR UPDATE" : ""),
          [incident.id],
        );
        if (!active || ["RESOLVED", "CANCELLED"].includes(active.status))
          throw fail(404, "This SOS has ended.");
        if (
          req.staff.role === "qrt" &&
          !(await tx.get(
            "SELECT 1 FROM qrt_assignments WHERE emergency_id=? AND responder_id=? AND status IN ('assigned','accepted','en_route','arrived')",
            [incident.id, req.staff.id],
          ))
        )
          throw fail(404, "Active assigned SOS unavailable.");
        await tx.run(
          "INSERT INTO rescue_plans (id,sos_id,created_by,plan_json) VALUES (?,?,?,?)",
          [id, incident.id, req.staff.id, JSON.stringify(plan)],
        );
        await tx.run(
          "INSERT INTO safety_events (subject,actor,action,note) VALUES (?,?,?,?)",
          [incident.id, req.staff.id, "agnes_plan_generated", `Plan ${id}`],
        );
      });
      void notifyTracking(incident.id);
      res.json({
        success: true,
        plan: { ...plan, id, reviewStatus: "pending" },
      });
    } catch (error) {
      sendError(res, error);
    }
  });
  router.post("/rescue-plan/:id/review", async (req, res) => {
    try {
      const row = await dbGet("SELECT * FROM rescue_plans WHERE id=?", [
        req.params.id,
      ]);
      if (!row) throw fail(404, "Plan unavailable.");
      await rescueAccess(req.staff, row.sos_id);
      const { action, note = "", routeId } = req.body;
      if (
        !["accepted", "revised"].includes(action) ||
        typeof note !== "string" ||
        note.length > 1000 ||
        (action === "revised" && !note.trim())
      )
        throw fail(
          400,
          "Choose a review action and add a note for revisions (up to 1000 characters).",
        );
      const plan = JSON.parse(row.plan_json);
      if (
        action === "accepted" &&
        Date.now() - Date.parse(plan.generatedAt) > 120000
      )
        throw fail(
          409,
          "This plan is over two minutes old. Refresh before accepting.",
        );
      if (routeId && !plan.routes.some((r) => r.id === routeId))
        throw fail(400, "Choose a route from this plan.");
      if (action === "accepted" && (!routeId || !plan.routes.length))
        throw fail(
          400,
          "A calculated route is required before accepting a plan.",
        );
      if (action === "accepted") {
        const latest = await dbGet(
          "SELECT latitude,longitude FROM sos_locations WHERE sos_id=? ORDER BY id DESC LIMIT 1",
          [row.sos_id],
        );
        if (
          latest &&
          (!plan.location ||
            latest.latitude !== plan.location.latitude ||
            latest.longitude !== plan.location.longitude)
        )
          throw fail(
            409,
            "The person has moved. Refresh the rescue plan before accepting.",
          );
      }
      await dbTransaction(async (tx) => {
        const updated = await tx.run(
          "UPDATE rescue_plans SET review_status=? WHERE id=?",
          [action, row.id],
        );
        if (!updated.changes) throw fail(404, "Plan access has ended.");
        await tx.run(
          "INSERT INTO safety_events (subject,actor,action,note) VALUES (?,?,?,?)",
          [
            row.sos_id,
            req.staff.id,
            `agnes_plan_${action}`,
            `Plan ${row.id}${routeId ? ` · ${routeId}` : ""}${note.trim() ? ` · ${note.trim()}` : ""}`,
          ],
        );
      });
      void notifyTracking(row.sos_id);
      res.json({ success: true, reviewStatus: action });
    } catch (error) {
      sendError(res, error);
    }
  });
  return router;
}
export default createRescuePlansRouter();
