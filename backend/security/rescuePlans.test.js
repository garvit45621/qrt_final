import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import express from "express";

// PostgreSQL checks run in a separate, disposable schema. No shared users or SOS
// records are changed, and integration tests never send emergency notifications.
const postgres = process.env.SURAKSHA_RESCUE_PG_TEST === "1";
let adminPool, schema;
if (postgres) {
  await import("dotenv/config");
  if (!process.env.DATABASE_URL)
    throw new Error("DATABASE_URL required for PostgreSQL integration checks");
  const { default: pg } = await import("pg/lib/index.js");
  const url = new URL(process.env.DATABASE_URL);
  schema = `suraksha_rescue_test_${randomUUID().replace(/-/g, "")}`;
  adminPool = new pg.Pool({
    connectionString: url.href,
    ssl: ["localhost", "127.0.0.1"].includes(url.hostname)
      ? false
      : { rejectUnauthorized: false },
  });
  await adminPool.query(`CREATE SCHEMA ${schema}`);
  url.searchParams.set("options", `-c search_path=${schema}`);
  process.env.DATABASE_URL = url.href;
} else delete process.env.DATABASE_URL;
process.env.SURAKSHA_DB_PATH = ":memory:";
process.env.SURAKSHA_PREVIEW = "1";
const { default: db, initDatabase } = await import("../db.js");
await initDatabase();
const { dbGet, dbAll, dbRun } = await import("../db/adapter.js");
const { getPgPool } = await import("../db/postgres.js");
const { hashPassword } = await import("./staffAccess.js");
const { createRescuePlansRouter } = await import("../routes/rescuePlans.js");
const { generateLiveRescuePlan, rankRoutes, trackingState } =
  await import("../services/rescuePlanner.js");
const { default: assignments } = await import("../routes/assignments.js");
const { default: auth } = await import("../routes/auth.js");
const { default: tracking } = await import("../routes/tracking.js");
const fresh = () => new Date().toISOString();
const origin = { latitude: 12, longitude: 77, accuracy: 5 };
const direct = {
  distance: 112,
  duration: 60,
  geometry: {
    coordinates: [
      [77, 12],
      [77, 12.001],
    ],
  },
};
const detour = {
  distance: 330,
  duration: 140,
  geometry: {
    coordinates: [
      [77, 12],
      [77.001, 12],
      [77.001, 12.001],
      [77, 12.001],
    ],
  },
  legs: [
    {
      steps: [
        {
          name: "Lit road",
          distance: 330,
          maneuver: { type: "turn", modifier: "left" },
        },
      ],
    },
  ],
};

test(`assigned rescue planning lifecycle and isolation (${postgres ? "PostgreSQL" : "SQLite"})`, async () => {
  const app = express();
  app.use(express.json());
  app.use("/auth", auth);
  app.use("/assignments", assignments);
  app.use("/tracking", tracking);
  app.use(
    "/agnes",
    createRescuePlansRouter({
      generate: (ctx, deps) =>
        generateLiveRescuePlan(ctx, {
          ...deps,
          routeLookup: async () => [direct, detour],
        }),
      advice: async () => ({
        guidance:
          "Check the mapped hazard and confirm the final approach with dispatch.",
      }),
    }),
  );
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (path, token, body, method) => {
    const response = await fetch(base + path, {
      method: method || (body ? "POST" : "GET"),
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, data: await response.json() };
  };
  try {
    const tokens = {};
    for (const [id, role, college] of [
      ["responder", "qrt", "Rescue Campus"],
      ["other", "qrt", "Rescue Campus"],
      ["officer", "officer", "Rescue Campus"],
      ["system", "superadmin", "Rescue Campus"],
      ["outsider", "officer", "Another Campus"],
      ["person", "student", "Rescue Campus"],
    ]) {
      await dbRun(
        "INSERT INTO users (id,name,role,passkey,college_name) VALUES (?,?,?,?,?)",
        [id, id, role, hashPassword("rescue-test-password"), college],
      );
      const login = await call("/auth/login", null, {
        id,
        passkey: "rescue-test-password",
      });
      assert.equal(login.status, 200);
      tokens[id] = login.data.token;
    }
    await dbRun(
      "INSERT INTO sos_alerts (id,user_id,user_name,latitude,longitude,location_name,status) VALUES ('rescue-sos','person','Test person',12.002,77,'GPS location','RESPONDER_ON_THE_WAY')",
    );
    await dbRun(
      "INSERT INTO sos_locations (sos_id,user_id,latitude,longitude,accuracy,received_at) VALUES (?,?,?,?,?,?)",
      ["rescue-sos", "person", 12.001, 77, 6, fresh()],
    );
    await dbRun(
      "INSERT INTO qrt_assignments (id,emergency_id,responder_id,assigned_by,emergency_json,route_json,history_json) VALUES (?,?,?,?,?,?,?)",
      [
        "assignment",
        "rescue-sos",
        "responder",
        "officer",
        JSON.stringify({ category: "SOS", latitude: 12.002, longitude: 77 }),
        "{}",
        "[]",
      ],
    );
    await dbRun(
      "INSERT INTO dark_spots (id,title,location,lumens,severity,status,description,campus,latitude,longitude) VALUES (?,?,?,?,?,?,?,?,?,?)",
      [
        "hazard",
        "Unlit passage",
        "GPS location",
        10,
        "High",
        "Reported",
        "Test report",
        "rescue campus",
        12.0005,
        77,
      ],
    );
    await dbRun(
      "INSERT INTO campus_waypoints (id,campus,name,latitude,longitude,kind,lumens,verified) VALUES (?,?,?,?,?,?,?,?)",
      [
        "zone",
        "rescue campus",
        "Verified gate",
        12.001,
        77.0001,
        "SAFE_ZONE",
        100,
        1,
      ],
    );
    assert.equal(
      (await call("/agnes/rescue-plan", null, { sosId: "rescue-sos" })).status,
      401,
    );
    assert.equal(
      (await call("/agnes/rescue-plan", tokens.other, { sosId: "rescue-sos" }))
        .status,
      404,
    );
    assert.equal(
      (
        await call("/agnes/rescue-plan", tokens.outsider, {
          sosId: "rescue-sos",
        })
      ).status,
      404,
    );
    assert.equal(
      (await call("/agnes/rescue-plan", tokens.person, { sosId: "rescue-sos" }))
        .status,
      403,
    );
    assert.equal(
      (
        await call("/agnes/rescue-plan", tokens.officer, {
          sosId: "rescue-sos",
        })
      ).status,
      200,
    );
    assert.equal(
      (await call("/agnes/rescue-plan", tokens.system, { sosId: "rescue-sos" }))
        .status,
      200,
    );
    const generated = await call("/agnes/rescue-plan", tokens.responder, {
      sosId: "rescue-sos",
      origin,
      routingConsent: true,
      aiConsent: true,
    });
    assert.equal(generated.status, 200);
    const plan = generated.data.plan;
    assert.equal(plan.location.latitude, 12.001);
    assert.equal(plan.tracking.status, "LIVE");
    assert.equal(plan.location.accuracy, 6);
    assert.equal(plan.routes[0].hazardIds.length, 0);
    assert.equal(plan.routes[0].distanceMeters, 330);
    assert.equal(plan.routes[1].hazardIds.length, 1);
    assert.equal(plan.ai.status, "live");
    assert.equal(plan.safeZones[0].name, "Verified gate");
    assert.ok(plan.availableResponders.some((u) => u.id === "other"));
    assert.ok(!plan.availableResponders.some((u) => u.id === "responder"));
    assert.equal(
      (
        await call("/agnes/rescue-plan/" + plan.id + "/review", tokens.other, {
          action: "accepted",
          routeId: plan.routes[0].id,
        })
      ).status,
      404,
    );
    const review = await call(
      "/agnes/rescue-plan/" + plan.id + "/review",
      tokens.responder,
      { action: "accepted", routeId: plan.routes[0].id },
    );
    assert.equal(review.status, 200);
    assert.equal(
      (await dbGet("SELECT status FROM qrt_assignments WHERE id='assignment'"))
        .status,
      "assigned",
    );
    assert.equal(
      (
        await call(
          "/agnes/rescue-plan/" + plan.id + "/review",
          tokens.responder,
          {
            action: "revised",
            note: "Use the alternative entrance confirmed by dispatch.",
            routeId: plan.routes[1].id,
          },
        )
      ).status,
      200,
    );
    assert.equal(
      (
        await call("/assignments/assignment/notes", tokens.other, {
          note: "unauthorized",
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await call("/assignments/assignment/notes", tokens.responder, {
          note: "Gate confirmed with dispatch.",
        })
      ).status,
      201,
    );
    const latest = await call("/tracking/rescue-sos/latest", tokens.responder);
    assert.equal(latest.status, 200);
    assert.equal(latest.data.location.latitude, 12.001);
    assert.equal(latest.data.snapshot, false);
    await dbRun(
      "INSERT INTO sos_locations (sos_id,user_id,latitude,longitude,received_at) VALUES (?,?,?,?,?)",
      ["rescue-sos", "person", 12.0011, 77, fresh()],
    );
    assert.equal(
      (
        await call(
          "/agnes/rescue-plan/" + plan.id + "/review",
          tokens.responder,
          { action: "accepted", routeId: plan.routes[0].id },
        )
      ).status,
      409,
    );
    for (const status of ["accepted", "en_route", "arrived", "resolved"])
      assert.equal(
        (
          await call(
            "/assignments/assignment/status",
            tokens.responder,
            { status },
            "PATCH",
          )
        ).status,
        200,
      );
    assert.equal(
      (
        await call("/agnes/rescue-plan", tokens.responder, {
          sosId: "rescue-sos",
        })
      ).status,
      404,
    );
    assert.equal(
      (await call("/tracking/rescue-sos/latest", tokens.responder)).status,
      404,
    );
    assert.equal(
      (await dbAll("SELECT * FROM rescue_plans WHERE sos_id='rescue-sos'"))
        .length,
      0,
    );
    const audit = await dbAll(
      "SELECT action FROM safety_events WHERE subject='rescue-sos'",
    );
    for (const action of [
      "agnes_plan_generated",
      "agnes_plan_accepted",
      "agnes_plan_revised",
      "responder_note",
      "resolved",
    ])
      assert.ok(audit.some((e) => e.action === action));
    const second = await call("/tracking/start", tokens.person, {
      consent: true,
      latitude: 12,
      longitude: 77,
    });
    assert.equal(second.status, 201);
    const cancelId = second.data.sosId;
    assert.equal(
      (
        await call("/assignments", tokens.officer, {
          emergency_id: cancelId,
          responder_id: "other",
        })
      ).status,
      201,
    );
    assert.equal(
      (await call("/agnes/rescue-plan", tokens.other, { sosId: cancelId }))
        .status,
      200,
    );
    await dbRun("UPDATE users SET disabled=1 WHERE id='other'");
    assert.equal(
      (await call("/agnes/rescue-plan", tokens.other, { sosId: cancelId }))
        .status,
      403,
    );
    await dbRun("UPDATE users SET disabled=0 WHERE id='other'");
    assert.equal(
      (await call(`/tracking/${cancelId}/stop`, tokens.person, {})).status,
      200,
    );
    assert.equal(
      (await call("/agnes/rescue-plan", tokens.other, { sosId: cancelId }))
        .status,
      404,
    );
    assert.equal(
      (await dbAll("SELECT * FROM rescue_plans WHERE sos_id=?", [cancelId]))
        .length,
      0,
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
    db.close();
    if (postgres) {
      await getPgPool().end();
      if (!/^suraksha_rescue_test_[a-f0-9]{32}$/.test(schema))
        throw new Error("Invalid test cleanup target");
      await adminPool.query(`DROP SCHEMA ${schema} CASCADE`);
      await adminPool.end();
    }
  }
});

test("route validation, missing GPS, denied sharing, stale fixes and outages never fabricate a route", async () => {
  const location = {
    latitude: 12.001,
    longitude: 77,
    received_at: new Date(Date.now() - 60000).toISOString(),
    accuracy: 70,
  };
  const context = {
    incident: { id: "sos", status: "ACTIVE_DISPATCH" },
    location,
    origin,
    hazards: [],
    safeZones: [],
    availableResponders: [],
    severity: "SOS",
    routingConsent: false,
  };
  const missing = await generateLiveRescuePlan({ ...context, location: null });
  assert.equal(missing.location, null);
  assert.equal(missing.routes.length, 0);
  let calls = 0;
  const privatePlan = await generateLiveRescuePlan(context, {
    routeLookup: async () => {
      calls++;
      return [direct];
    },
  });
  assert.equal(calls, 0);
  assert.equal(privatePlan.routes.length, 0);
  assert.equal(privatePlan.tracking.status, "STALE");
  const offline = await generateLiveRescuePlan(
    { ...context, routingConsent: true, aiConsent: true },
    {
      routeLookup: async () => {
        throw Error("offline");
      },
      advice: async () => {
        throw Error("offline");
      },
    },
  );
  assert.equal(offline.routeStatus, "unavailable");
  assert.equal(offline.ai.status, "unavailable");
  assert.ok(
    offline.warnings.some((w) => w.includes("routing service is unavailable")),
  );
  assert.equal(
    rankRoutes(
      [
        {
          ...direct,
          geometry: {
            coordinates: [
              [0, 0],
              [1, 1],
            ],
          },
        },
      ],
      [],
      location,
      origin,
    ).length,
    0,
  );
  assert.equal(
    trackingState({
      ...location,
      received_at: new Date(Date.now() - 100000).toISOString(),
    }).status,
    "OFFLINE",
  );
  assert.equal(
    trackingState({ latitude: 0, longitude: 0, received_at: fresh() }).status,
    "LIVE",
  );
});
