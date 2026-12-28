# Suraksha web portal handoff

## Run locally

Use Node 22 or newer and PowerShell. Run each block in a separate terminal, starting in the qrt_final repository. Use npm ci once per folder on a fresh checkout. Stop any previous process using the chosen port before restarting.

### Isolated preview

```powershell
Set-Location backend
node scripts/previewStaffFlows.js
```

```powershell
Set-Location frontend
$env:SURAKSHA_PREVIEW='1'
npm run dev -- --host 127.0.0.1 --port 3010 --strictPort
```

The preview uses a loopback API on 5006, an in-memory SQLite database and a fresh shared password printed in the backend terminal. Restarting erases preview changes. Verify the isolatedPreview flag at [health](http://127.0.0.1:3010/api/health). Leave VITE_API_BASE_URL unset. No SMS or WhatsApp dispatch is enabled in this preview. External map requests can still leave the device.

| ID | Login | Workspace |
|---|---|---|
| verify-student | [Personnel](http://127.0.0.1:3010/login) | Student safety |
| verify-qrt | Personnel | My assignments |
| verify-officer | Personnel | Security operations |
| verify-admin | [Admin](http://127.0.0.1:3010/admin/login) | Estates prevention center |
| verify-superadmin | Admin | System Admin |

Safety analytics is a tab for officers and both administrator roles. Use separate browser tabs for each role. Preview IDs are not credentials for the persistent database.

### Persistent local development

```powershell
Set-Location backend
$env:PORT='5005'
npm run dev
```

```powershell
Set-Location frontend
Remove-Item Env:SURAKSHA_PREVIEW -ErrorAction SilentlyContinue
npm run dev
```

Open [Suraksha](http://localhost:3000/login). This server can send messages if configured. Use the isolated preview for drills. Back up backend/database.sqlite before starting against existing records. SURAKSHA_DB_PATH overrides that file. Set SURAKSHA_DEFAULT_COLLEGE to the campus used by the staff accounts.

## Workspaces and files

All UI modules below are in frontend/src/components/modules. The existing React/Vite shell, API helper and proxy are in frontend/src/App.tsx, frontend/src/api/client.ts and frontend/vite.config.ts.

- Student — SOSLocationSharing.tsx, SafetyTools.tsx, IncidentReportWizard.tsx and safety.css. Five-second countdown, optional shake, voice and sustained sound, foreground sharing, pause, cancel, event timeline, emergency contact, linked and anonymous reports. The report form omits unimplemented attachments. Anonymous records exclude the reporter ID but free text can still identify people.
- QRT — QRTResponderDashboard.tsx, LiveSOSTracking.tsx and LiveSOSMap.tsx. Review the assigned SOS, GPS details, last fix, map, directions and transition controls. The backend prevents overlapping active assignments. Accept, travel, arrive and resolve in order or reject a new assignment.
- Security — SecurityDispatchDashboard.tsx and CampusOperations.tsx. Search and filter the queue, select map points, acknowledge, record notes, flag critical incidents, rank available responders by direct distance when GPS exists, assign manually and monitor updates. Escalation flags the queue. It does not call external emergency services.
- Estates — EstatesWorkspace.tsx, CampusOperations.tsx and WalkingRoutes.tsx. Attach a GPS fix to a hazard, assign an owner, update the maintenance state and review completion times. SafeWalk compares walking alternatives if configured.
- System Admin — SystemAdminHome.tsx, CampusOperations.tsx and PrivacyProtectionCenter.tsx. Existing staff directory, approval, role and account controls plus recent events, active sessions, database check, personal export, SMS status and event-retention policy. Roles use fixed backend permissions. Administrators manage their own campus.
- Analytics — SafetyAnalyticsHub.tsx uses visible reports for trends, areas, categories, resolution and peak hours. Arrival time uses recorded assignment and arrival events. Officer and System Admin date-only views also include SOS responses. Comparisons match named locations within 30 days of completed maintenance. Limited follow-up and filters can skew counts. Export returns filtered JSON.

Backend work includes backend/db.js, index.js, package.json, routes/{auth,tracking,assignments,sos,incidents,darkspots,maintenance,analytics,staff,agnes}.js, security/staffAccess.js, services/sosTracking.js and scripts/previewStaffFlows.js. Tests include backend/security/{staffFlow,tracking}.test.js and frontend/src/components/modules/LiveSOSTracking.test.tsx. This working tree also includes earlier authentication and dependency edits.

## Data and API

Startup creates missing SQLite structures. Incidents gain reporter, severity and campus. Dark spots gain latitude, longitude and campus. sos_tracking links the owner to an SOS, sos_locations stores successive fixes with accuracy and server receipt time, safety_events stores activity and notes, safety_preferences stores a contact and safety_policy stores campus retention and SMS preferences. Existing sos_alerts and qrt_assignments hold emergency and assignment state. Tracking freshness is derived from receipt time. Closing a tracked SOS deletes its fix history and redacts coordinates in the alert and assignment snapshots. Older closed records are not retroactively scrubbed. Retention applies to event rows on subsequent writes, not backups or all database tables.

All paths below use /api. Use the existing bearer session on protected requests.

| Methods and paths | Purpose |
|---|---|
| POST /auth/signup, /auth/login, /auth/logout and GET /auth/verify | Existing account and portal verification. Students can register directly. Personnel requests including Estates require approval. Public System Admin registration is rejected. |
| POST /tracking/start, /tracking/:id/location, /tracking/:id/stop | Owner starts with consent and valid GPS, updates or cancels |
| GET /tracking/mine, /tracking/:id/latest, /tracking/:id/history | Owner timeline and protected active fixes, up to 1000 history rows |
| GET and PUT /tracking/preferences | Personal emergency contact |
| GET /sos/active and POST /sos/:id/acknowledge, /events, /resolve, /cancel | Officer queue and actions. Append each action to /sos/:id |
| GET and POST /assignments, GET /assignments/responders, PUT /assignments/position, PATCH /assignments/:id/status | Availability, optional responder GPS, dispatch and transitions |
| GET and POST /incidents, GET /incidents/mine, PATCH /incidents/:id/status | Reports, history and review |
| GET and POST /darkspots, PATCH /darkspots/:id/clear, GET and POST /maintenance, PATCH /maintenance/:id | Hazard and task lifecycle |
| GET and POST /staff, PATCH /staff/:id, GET /staff/overview, GET and PUT /staff/operations | Account administration and campus policy |
| GET /analytics/charts | Filters from, to, area, category and severity. Dates use UTC |

## Tracking and configuration

The browser asks before sharing. Keep the page open. SOS requires an initial fix. Denial or initial GPS failure means no new tracked alert was sent. Pausing leaves the last fix visible. Resuming requests a fresh fix. The browser watches GPS, limits sends to one every five seconds and requests a fresh fix every ten seconds. The owner checks closure every four seconds. Logging out cancels the owner's active sharing.

WebSocket /api/tracking/socket authenticates using the first message. Change notifications prompt an authorized HTTPS read. The owner, active assigned responder and same-campus security officer can read active fixes. Neither admin role gets blanket GPS access. The client retries sockets after three seconds and polls every 15 seconds. Security uses polling. After 30 seconds the last fix is stale and after 90 seconds it is offline. A disconnected map uses last-known labeling. A disconnected device cannot learn of remote closure until it reconnects. Responder positions are opt-in, in memory and expire from the roster after 90 seconds.

- Use HTTPS and WSS outside localhost. Proxy /api including WebSocket upgrade and preserve Host. TRACKING_ORIGIN allows an explicit alternate frontend origin. Sessions, responder positions and socket subscriptions are process-local.
- Leaflet uses OpenStreetMap network tiles. Optional VITE_GOOGLE_MAPS_API_KEY enables Google Maps on the single-person view. Restrict the key to allowed domains. External directions share coordinates with the chosen provider.
- Configure VITE_WALK_ROUTER_URL with a trusted OSRM-compatible walking route prefix including its profile, without coordinates. Rebuild the frontend. The opt-in request sends origin and destination to that server. Alternatives rank by number of unresolved geotagged hazards within 40 metres, then duration. Reports cannot guarantee a safe path. The separate straight-line estimate assumes 80 metres per minute.
- For tracked SOS SMS set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PHONE_NUMBER and EMERGENCY_RECIPIENT_PHONE on the server and enable the campus policy. Existing WhatsApp delivery is independent. Keep secrets out of frontend variables.

## Verification and remaining work

Run npm test in backend. Run npm test and npm run build in frontend. Backend passed 8 tests, frontend passed 12 Vitest and 8 shake tests. Chrome checks used isolated preview data and emulated positions. Keyboard login reached all five roles at sampled widths from 375 to 1440 px. A three-session drill verified SOS, assignment, marker update, response transitions and closure. Separate checks covered countdown cancellation, GPS denial, network interruption and recovery, access denial, reports, maintenance and real-record analytics. The socket retry test uses a test double.

Before deployment, validate real devices, sensor permissions and false triggers, map and routing services, message delivery, screen readers, campus data migration and operational escalation. The separate native mobile client still uses its legacy trigger and status endpoints. Legacy unauthenticated submissions and records without campus metadata need a deployment policy and migration. Confidential categories are excluded from normal queues and charts. The existing restricted-case module is retired, so arrange an authorized review path before accepting such reports. The preview omits external integrations. No production readiness or full accessibility certification is implied.
