// Live rescue planning uses only the supplied GPS fixes and database reports.
// The older demonstration solver contains fixed campus topology and is intentionally
// not used for operational rescue plans.
export const validFix = (p) =>
  Number.isFinite(p?.latitude) &&
  Math.abs(p.latitude) <= 90 &&
  Number.isFinite(p?.longitude) &&
  Math.abs(p.longitude) <= 180;
export const isoTime = (value) =>
  value instanceof Date
    ? value.toISOString()
    : typeof value === "string"
      ? value.includes("T")
        ? value
        : value.replace(" ", "T") + "Z"
      : null;
export function trackingState(location, now = Date.now()) {
  const stamp = Date.parse(isoTime(location?.received_at));
  const age = Number.isFinite(stamp)
    ? Math.max(0, Math.floor((now - stamp) / 1000))
    : null;
  return {
    status:
      !validFix(location) || age === null || age > 90
        ? "OFFLINE"
        : age > 30
          ? "STALE"
          : "LIVE",
    ageSeconds: age,
  };
}
export function distanceMeters(a, b) {
  const rad = Math.PI / 180;
  const lat = (b.latitude - a.latitude) * rad,
    lng = (b.longitude - a.longitude) * rad;
  const h =
    Math.sin(lat / 2) ** 2 +
    Math.cos(a.latitude * rad) *
      Math.cos(b.latitude * rad) *
      Math.sin(lng / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
}
function pathDistance(fix, coordinates) {
  // Local tangent plane in metres; suitable for campus-sized route segments.
  const scaleX = 111320 * Math.cos((fix.latitude * Math.PI) / 180),
    scaleY = 111320;
  let best = Infinity;
  for (let i = 1; i < coordinates.length; i++) {
    const a = coordinates[i - 1],
      b = coordinates[i];
    const ax = (a[0] - fix.longitude) * scaleX,
      ay = (a[1] - fix.latitude) * scaleY;
    const dx = (b[0] - a[0]) * scaleX,
      dy = (b[1] - a[1]) * scaleY;
    const t = Math.max(
      0,
      Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)),
    );
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}
export function routingConfig() {
  return {
    url:
      process.env.RESCUE_ROUTER_URL ||
      "https://router.project-osrm.org/route/v1/driving",
    mode: process.env.RESCUE_ROUTER_MODE || "driving",
  };
}
export async function fetchRescueRoutes(origin, destination) {
  const config = routingConfig();
  const url = `${config.url.replace(/\/$/, "")}/${origin.longitude},${origin.latitude};${destination.longitude},${destination.latitude}?alternatives=true&overview=full&geometries=geojson&steps=true`;
  const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error("Routing service unavailable");
  const data = await response.json();
  if (data.code !== "Ok" || !Array.isArray(data.routes))
    throw new Error("No route coverage");
  return data.routes;
}
export function rankRoutes(routes, hazards, destination, origin) {
  return routes
    .slice(0, 3)
    .flatMap((r, index) => {
      const points = r.geometry?.coordinates;
      if (
        !Array.isArray(points) ||
        points.length < 2 ||
        points.length > 100000 ||
        !points.every(
          (p) =>
            Array.isArray(p) && validFix({ latitude: p[1], longitude: p[0] }),
        ) ||
        !Number.isFinite(r.distance) ||
        r.distance < 0 ||
        !Number.isFinite(r.duration) ||
        r.duration < 0
      )
        return [];
      const first = { latitude: points[0][1], longitude: points[0][0] };
      const last = { latitude: points.at(-1)[1], longitude: points.at(-1)[0] };
      // Reject routes whose snapped ends are far from the real GPS points.
      if (
        distanceMeters(last, destination) > 300 ||
        distanceMeters(first, origin) > 300
      )
        return [];
      const nearby = hazards
        .filter((h) => validFix(h) && pathDistance(h, points) <= 40)
        .map((h) => h.id);
      const instructions = (r.legs || [])
        .flatMap((leg) =>
          (leg.steps || []).map((step) => ({
            text: `${step.maneuver?.type === "arrive" ? "Arrive at" : step.maneuver?.modifier ? `Continue ${step.maneuver.modifier} on` : "Continue on"} ${String(step.name || "unnamed path").slice(0, 120)}`,
            distanceMeters: Number.isFinite(step.distance)
              ? Math.round(step.distance)
              : null,
          })),
        )
        .slice(0, 80);
      return [
        {
          id: `route-${index + 1}`,
          coordinates: points,
          distanceMeters: Math.round(r.distance),
          durationSeconds: Math.round(r.duration),
          hazardIds: nearby,
          mappedHazardScore: Math.max(0, 100 - nearby.length * 25),
          instructions,
          destinationOffsetMeters: Math.round(
            distanceMeters(last, destination),
          ),
        },
      ];
    })
    .sort(
      (a, b) =>
        a.hazardIds.length - b.hazardIds.length ||
        a.durationSeconds - b.durationSeconds,
    );
}
export async function generateLiveRescuePlan(
  context,
  { routeLookup = fetchRescueRoutes, advice = null } = {},
) {
  const {
    incident,
    location,
    origin,
    hazards,
    safeZones,
    availableResponders,
  } = context;
  const generatedAt = new Date().toISOString();
  const tracking = trackingState(location);
  if (context.snapshot) tracking.status = "OFFLINE";
  const warnings = [];
  let routes = [],
    routeStatus = "unavailable";
  if (!validFix(location))
    warnings.push(
      "No person GPS fix has been received. Confirm the location with dispatch.",
    );
  else if (tracking.status !== "LIVE")
    warnings.push(
      "The destination is a last known location. Confirm it before proceeding.",
    );
  if (location?.accuracy > 50)
    warnings.push(
      `GPS accuracy is ±${Math.round(location.accuracy)} m; the person may be away from the pin.`,
    );
  if (!validFix(origin))
    warnings.push(
      "Share your current GPS to calculate a route and arrival estimate.",
    );
  const mappedHazards = hazards.filter(validFix);
  const unlocated = hazards.length - mappedHazards.length;
  if (unlocated)
    warnings.push(
      `${unlocated} open hazard reports have no GPS and cannot be checked against a route.`,
    );
  if (
    validFix(origin) &&
    validFix(location) &&
    context.routingConsent === true
  ) {
    try {
      routes = rankRoutes(
        await routeLookup(origin, location),
        mappedHazards,
        location,
        origin,
      );
      routeStatus = routes.length ? "ready" : "unavailable";
      if (!routes.length)
        warnings.push(
          "The routing service has no usable route to these GPS points. Use external navigation or contact dispatch.",
        );
    } catch {
      warnings.push(
        "The routing service is unavailable. Retry or use external navigation.",
      );
    }
  }
  if (routes[0]?.hazardIds.length)
    warnings.push(
      "Every returned alternative may include mapped hazards. Review the marked reports before following it.",
    );
  if (routes[0]?.destinationOffsetMeters > 30)
    warnings.push(
      `The mapped route ends ${routes[0].destinationOffsetMeters} m from the GPS fix. Confirm the final approach.`,
    );
  const aiConfigured = Boolean(
    process.env.AGNES_API_KEY &&
    process.env.AGNES_API_KEY !== "your-agnes-api-key-here",
  );
  let ai = {
    status:
      aiConfigured && context.aiConsent !== true
        ? "not_requested"
        : "unavailable",
    guidance: null,
    reason: aiConfigured
      ? "Agnes AI advice has not been requested for this plan."
      : "Agnes AI is not configured. GPS and mapped report checks remain available.",
  };
  if (advice && context.aiConsent === true) {
    try {
      const result = await advice({
        severity: context.severity,
        trackingStatus: tracking.status,
        hazards: mappedHazards.map((h) => ({
          title: h.title,
          severity: h.severity,
        })),
        route: routes[0]
          ? {
              distanceMeters: routes[0].distanceMeters,
              durationSeconds: routes[0].durationSeconds,
              hazardCount: routes[0].hazardIds.length,
            }
          : null,
        warnings,
      });
      if (typeof result?.guidance === "string" && result.guidance.trim())
        ai = {
          status: "live",
          guidance: result.guidance.slice(0, 1500),
          reason: null,
        };
      else
        ai = {
          ...ai,
          reason: "Agnes AI is unavailable. Retry for updated advice.",
        };
    } catch {
      ai = {
        ...ai,
        reason: "Agnes AI is unavailable. Retry for updated advice.",
      };
    }
  }
  return {
    sosId: incident.id,
    generatedAt,
    guidance:
      "Review GPS freshness and mapped hazards. Confirm your actions with dispatch.",
    location: validFix(location)
      ? { ...location, received_at: isoTime(location.received_at) }
      : null,
    origin: validFix(origin) ? origin : null,
    tracking,
    severity: context.severity,
    emergencyStatus: incident.status,
    routes,
    routeStatus,
    routeMode: routingConfig().mode,
    routeProvider: new URL(routingConfig().url).host,
    scoreExplanation:
      "Mapped hazard score = 100 minus 25 per open GPS report within 40 m of a route, minimum 0. It is not a safety guarantee; lighting coverage and unreported hazards are unknown.",
    hazards: mappedHazards,
    unmappedHazards: unlocated,
    nearbyReports: hazards.filter(
      (h) =>
        h.location?.toLowerCase() === incident.location_name?.toLowerCase() ||
        (validFix(h) &&
          validFix(location) &&
          distanceMeters(h, location) <= 300),
    ),
    safeZones: validFix(location)
      ? safeZones
          .filter(validFix)
          .map((p) => ({
            ...p,
            distanceMeters: Math.round(distanceMeters(location, p)),
          }))
          .filter((p) => p.distanceMeters <= 1500)
          .sort((a, b) => a.distanceMeters - b.distanceMeters)
          .slice(0, 5)
      : [],
    availableResponders,
    warnings,
    ai,
  };
}
