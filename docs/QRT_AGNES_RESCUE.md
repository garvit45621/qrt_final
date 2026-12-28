# QRT Agnes rescue workflow

After signing in as QRT, select an active assignment and open **Agnes Rescue Plan** next to its live map. The responder can accept the assignment, start en route, mark arrival, add a response note, and resolve the SOS. Plan review does not change assignment status.

## Data and access

- Uses the existing authentication sessions, assignments, PostgreSQL/SQLite adapter, SOS fixes and tracking WebSocket.
- QRT access requires an approved account and a current assignment to the requested active SOS. Officers and System Admins are limited to their campus. Closed, rejected, disabled and unassigned access is denied on the backend.
- The latest saved GPS fix overrides the original SOS coordinate. The map retains last known fixes during connection loss and labels LIVE (up to 30 seconds), STALE (31–90 seconds), or OFFLINE (over 90 seconds, missing data or lost connection).
- `rescue_plans` stores generated plan snapshots and review status. `safety_events` records generation, acceptance, revision and responder notes. Ending an SOS deletes its plan snapshots and GPS history, preserving audit event references without coordinates.
- `campus_waypoints` holds campus-scoped verified safe zones and lit waypoints (`id`, `campus`, `name`, `latitude`, `longitude`, `kind`, `lumens`, `verified`). Only existing verified records within 1.5 km are shown. Populate this table with surveyed campus data using the authorized database administration workflow. Empty databases show an explicit empty state.
- No fixed campus route, invented ETA or generated GPS is used by this QRT workflow. Existing demonstration/benchmark code is not used by the operational planner.

## Routing and Agnes configuration

In `backend/.env` (ignored by Git):

```dotenv
PORT=5005
DATABASE_URL=<your existing PostgreSQL connection string>
RESCUE_ROUTER_URL=https://router.project-osrm.org/route/v1/driving
RESCUE_ROUTER_MODE=driving
AGNES_API_KEY=<your Agnes API key, if available>
AGNES_BASE_URL=https://apihub.agnes-ai.com/v1
AGNES_MODEL=agnes-3.0-pro
```

Routing uses OSRM-compatible GeoJSON responses. The public default provides road driving estimates. Configure a campus walking router and its correct profile/mode if campus footpath coverage is required. Provider availability, campus coverage and reported hazards limit the recommendation.

Responder GPS sharing starts only when the responder enables it. Browser GPS requires localhost or HTTPS; a plain HTTP LAN IP may not support geolocation. Plan requests send responder and SOS coordinates to the displayed routing provider only when the route-sharing box is selected. External navigation opens Google Maps only when clicked.

Route alternatives are ordered by the fewest open GPS hazard reports within 40 m, then travel time. The displayed mapped-hazard score is `max(0, 100 - 25 * nearbyReportCount)`, not a guarantee of safety or lighting. Unlocated reports are explicitly counted as unchecked. Routes snapped more than 300 m from either endpoint are rejected.

Agnes AI advice is optional and explicitly requested. It receives severity, route metrics, hazard descriptions and warnings; names, contact details and precise coordinates are excluded. Its output is advisory text only. Actual route geometry, distance and duration come from the routing service. Missing credentials or failed requests produce an unavailable state without blocking the emergency response controls.

Moving SOS targets flag the plan for refresh and hide the old route. Accepting a plan requires a calculated route, unchanged destination and a plan younger than two minutes. Revisions record the selected returned route and a required explanation; arbitrary unsurveyed routes are not generated.

## APIs

| API | Purpose |
| --- | --- |
| `GET /api/agnes/rescue-plan/config` | Routing provider, mode, Agnes configuration flag |
| `POST /api/agnes/rescue-plan` | Generate for `{sosId, origin?, routingConsent?, aiConsent?}` using authorized database context |
| `POST /api/agnes/rescue-plan/:id/review` | Record `{action: "accepted" or "revised", routeId?, note?}` |
| `POST /api/assignments/:id/notes` | Add a responder note to an active assigned SOS |
| Existing `/api/tracking/:id/latest` and tracking socket | Latest GPS and live changes |
| Existing `PATCH /api/assignments/:id/status` | Confirm each response stage |

## Run and verify

From the repository root:

```powershell
npm run dev
```

The backend waits for PostgreSQL schema verification before listening. Use the frontend URL printed by Vite and an approved QRT account with an active SOS assigned by Security.

Automated checks:

```powershell
npm --prefix backend test
npm --prefix frontend test
npm --prefix frontend run build
```

PostgreSQL integration test (from `backend/`, loads its existing `.env`):

```powershell
$env:SURAKSHA_RESCUE_PG_TEST='1'
node --test security/rescuePlans.test.js
Remove-Item Env:SURAKSHA_RESCUE_PG_TEST
```

This creates and drops a uniquely named test schema, uses isolated test users/SOS records, and sends no emergency notifications. It verifies actual PostgreSQL queries, assignment isolation, plan review, notes, fresh GPS, state transitions and coordinate removal after resolution. Test route responses are controlled so access/lifecycle results do not depend on external services.

For UI verification without touching real emergencies, `node backend/scripts/previewStaffFlows.js` starts an isolated in-memory API on 5006 and prints ephemeral credentials. Start a second frontend with `SURAKSHA_PREVIEW=1`; use `verify-qrt` and the printed password. Preview coordinates and assignments are explicitly labelled fixtures and are never added to PostgreSQL.
