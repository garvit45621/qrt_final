# Suraksha — Campus Safety, SOS Dispatch & Agnes Physical AI Platform

**Suraksha** is a full-stack campus safety and emergency response monorepo combining instant voice/panic SOS dispatch, real-time WhatsApp alerting, POSH Act (2013) statutory case workflows with DPDP PII redaction, and **Agnes AI** Track 03 Physical AI routing & acoustic distress triage.

---

## Key Capabilities

- **Instant Emergency SOS & Liquid Takeover**
  - **Shake-to-SOS Motion Trigger** ([shakeDetector.ts](frontend/src/utils/shakeDetector.ts), [ShakeSOSContext.tsx](frontend/src/context/ShakeSOSContext.tsx), [ShakeSOSTrigger.tsx](frontend/src/components/motion/ShakeSOSTrigger.tsx), [ShakeCountdownOverlay.tsx](frontend/src/components/motion/ShakeCountdownOverlay.tsx)): Detects vigorous 3x direction-reversing phone shakes via `DeviceMotionEvent` (`acceleration`, `accelerationIncludingGravity`, and `rotationRate`) while filtering walking and minor movements. Available on both the **Portal Gateway hero page** and **Student Safety Hub**, auto-armed on supported browsers (with iOS `requestPermission()` prompt), featuring a configurable `3s–5s` **Cancel SOS** countdown, safe **Test Mode**, and foreground-only monitoring.
  - Hands-free voice trigger ([VoiceActivationListener.tsx](frontend/src/components/voice/VoiceActivationListener.tsx), [VoiceSOSTrigger.tsx](frontend/src/components/motion/VoiceSOSTrigger.tsx)) listening for distress keywords (`help`, `suraksha`, `sos`, `emergency`, `bachao`, `madad`, `danger`, `save me`, `police`) and sustained high-decibel RMS spikes (`>= 84 dB`).
  - Fullscreen SOS takeover ([SOSLiquidTakeover.tsx](frontend/src/components/motion/SOSLiquidTakeover.tsx)) displaying live GPS telemetry, responder assignment, safe-haven evacuation instructions, Agnes AI acoustic threat triage, and live WhatsApp dispatch status with `wa.me` manual fallback if a gateway fails.
  - SQLite-backed SOS deduplication and persistence ([sos.js](backend/routes/sos.js), [db.js](backend/db.js)).

- **WhatsApp Emergency Alerting (Baileys Unlimited + Green API + Twilio)**
  - **Baileys WhatsApp Web Gateway** ([whatsappBaileysService.js](backend/services/whatsappBaileysService.js), [whatsapp.js](backend/routes/whatsapp.js)): Free unlimited sender linking via QR scan (`/api/whatsapp/qr` or standalone setup page `/api/whatsapp/setup`), 8-character phone pairing (`/api/whatsapp/pair`), and automatic opt-in subscriber capture.
  - **Student WhatsApp Configuration** ([WhatsAppContactModal.tsx](frontend/src/components/modules/WhatsAppContactModal.tsx)): Configure custom SOS recipient numbers, join via opt-in QR, or dispatch live test SOS messages.

- **Agnes AI Engine (Track 03 — Physical AI & Safety Intelligence)** ([agnesService.js](backend/services/agnesService.js), [agnes.js](backend/routes/agnes.js))
  - **Physical Rescue & Lumen-Aware Routing** ([AgnesPhysicalRescuePlanner.tsx](frontend/src/components/modules/AgnesPhysicalRescuePlanner.tsx)): Multi-constraint QRT dispatch and illuminated safe-corridor routing avoiding low-lumen dark spots, benchmarked side-by-side against a greedy Euclidean baseline (`npm run benchmark:agnes`).
  - **Acoustic Threat Triage** (`/api/agnes/acoustic-triage`): Classifies transcript + decibel spike telemetry (`CODE_RED_CRITICAL`, `HIGH`, `ELEVATED`, `LOW`) and escalates active SOS alerts in SQLite.
  - **SafeWalk Night Escort Planner** ([AgnesSafeWalkCard.tsx](frontend/src/components/modules/AgnesSafeWalkCard.tsx)): Illuminated night-escort pathing avoiding campus dark spots.
  - **POSH Statutory Triage & Zero-Knowledge PII Redaction** ([IncidentReportWizard.tsx](frontend/src/components/modules/IncidentReportWizard.tsx), [PoshCommitteePortal.tsx](frontend/src/components/modules/PoshCommitteePortal.tsx)): DPDP redaction (`[REDACTED_PHONE]`, etc.) and POSH Act 2013 classification.
  - **Ask Agnes Safety Copilot** ([AskAgnesCopilot.tsx](frontend/src/components/modules/AskAgnesCopilot.tsx)): Role-aware campus safety Q&A (`/api/agnes/copilot`).
  - Includes deterministic physics/compliance fallbacks so core triage and routing continue functioning even when upstream `AGNES_API_KEY` quota is unavailable or offline.

- **Multi-Role Campus Portals** ([App.tsx](frontend/src/App.tsx))
  - **Student Safety Hub** ([StudentSafetyHub.tsx](frontend/src/components/modules/StudentSafetyHub.tsx)), **Incident Report Wizard**, **Dark Spot Reporter** ([InfrastructureSpotReporter.tsx](frontend/src/components/modules/InfrastructureSpotReporter.tsx)), **Community Watch Feed** ([CommunityWatchFeed.tsx](frontend/src/components/modules/CommunityWatchFeed.tsx)), **Security Dispatch HQ** ([SecurityDispatchDashboard.tsx](frontend/src/components/modules/SecurityDispatchDashboard.tsx)), **POSH Committee Portal**, **Estates Admin Prevention Engine** ([SystemAdminPreventionEngine.tsx](frontend/src/components/modules/SystemAdminPreventionEngine.tsx)), **Safety Analytics Hub** ([SafetyAnalyticsHub.tsx](frontend/src/components/modules/SafetyAnalyticsHub.tsx)), and **Privacy Protection Center** ([PrivacyProtectionCenter.tsx](frontend/src/components/modules/PrivacyProtectionCenter.tsx)).

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, TypeScript, Vite 6, Tailwind CSS 3, Framer Motion, Lucide React |
| **Backend** | Node.js (ESM), Express 5, Better-SQLite3 (`database.sqlite`) |
| **Messaging** | `@whiskeysockets/baileys`, Green API, Twilio SDK |
| **AI Gateway** | Agnes AI (`/v1/chat/completions`, configurable model/base URL) + deterministic fallback engine |
| **Deployment** | Vercel frontend ([vercel.json](vercel.json) proxying `/api/*` to Render backend) |

---

## Repository Structure

```text
final/
├── package.json              # Root monorepo scripts (concurrent dev, build, benchmarks)
├── vercel.json               # Vercel SPA + /api/* backend rewrite config
├── .env.example              # Master environment variable template
├── backend/
│   ├── index.js              # Express REST server & SQLite/Baileys bootstrap
│   ├── db.js                 # SQLite schema & initialization (database.sqlite)
│   ├── benchmark_agnes.js    # Standard Agnes AI vs baseline benchmark runner
│   ├── routes/               # auth, sos, incidents, darkspots, posh, analytics, community, agnes, whatsapp
│   └── services/             # agnesService.js, whatsappBaileysService.js
└── frontend/
    ├── vite.config.ts        # Vite config
    ├── tests/                # Shake-to-SOS unit tests (node --test)
    └── src/
        ├── App.tsx           # Role switcher, navigation shell, global SOS, shake & voice listeners
        ├── api/client.ts     # Typed REST client & offline fallbacks
        ├── context/          # LanguageContext, ShakeSOSContext
        ├── utils/            # Reusable ShakeDetector motion engine
        └── components/       # auth, canvas, modules, motion, voice
```

---

## Getting Started

Use **Node.js 22 or newer** and npm. The backend's SQLite native dependency requires Node.js 22+.

### 1. Install Dependencies

```bash
npm install
npm --prefix backend ci
npm --prefix frontend ci
```

### 2. Configure Environment Variables

Copy the backend template if you want to configure optional integrations:

```bash
cp backend/.env.example backend/.env
```

The backend runs without third-party credentials; optional Agnes, Twilio, and Green API integrations are configured with the variables in that file. Keep real credentials out of Git.

### 3. Run Locally or on Another Host

Run the backend by itself:

```bash
npm run start:backend
```

The server listens on all network interfaces, uses the host-provided `PORT` environment variable, and defaults to port `5000`. Check `GET /api/health` to verify it is available. For clients on another machine, use the backend host's reachable IP or hostname and allow the port through its firewall. The SQLite database is created in `backend/database.sqlite` by default; set `SURAKSHA_DB_PATH` to an absolute path on persistent writable storage if database data must survive host restarts.

Run both frontend and backend for local development:

```bash
npm run dev
```

For a separate backend terminal, use `npm --prefix backend run dev`; for the frontend, use `npm --prefix frontend run dev`. Set `VITE_API_BASE_URL` to the backend origin in the frontend environment when the API is hosted at a different origin.

### 4. Production Build, Tests & Benchmarks

```bash
# Type-check & build frontend bundle
npm --prefix frontend run build

# Run Shake-to-SOS motion detection unit tests
node --test frontend/tests/shakeDetector.test.ts

# Run Agnes AI vs Euclidean baseline benchmark suite
npm run benchmark:agnes
```

---

## Core API Endpoints

| Route Group | Key Endpoints |
| --- | --- |
| **Health** | `GET /api/health` |
| **SOS Dispatch** | `POST /api/sos/trigger`, `GET /api/sos/active` |
| **WhatsApp Gateway** | `GET /api/whatsapp/status`, `POST /api/whatsapp/qr`, `POST /api/whatsapp/pair`, `POST /api/whatsapp/logout`, `GET /api/whatsapp/subscribers`, `GET /api/whatsapp/setup` |
| **Agnes AI** | `GET /api/agnes/status`, `POST /api/agnes/rescue-plan`, `POST /api/agnes/compare-baseline`, `GET /api/agnes/benchmarks`, `GET /api/agnes/waypoints`, `POST /api/agnes/acoustic-triage`, `POST /api/agnes/safewalk-plan`, `POST /api/agnes/posh-triage`, `POST /api/agnes/copilot` |
| **Reports & Safety Ops** | `/api/auth`, `/api/incidents`, `/api/darkspots`, `/api/posh`, `/api/analytics`, `/api/community` |

---

## Linking Unlimited WhatsApp Alerts (Baileys)

1. Start the backend server (`npm --prefix backend run start`).
2. Open `http://localhost:<PORT>/api/whatsapp/setup` (or use the in-app **WhatsApp Alert Settings** modal) to link a sender WhatsApp account via **QR code** or **8-digit phone pairing code**.
3. Once connected, SOS alerts automatically dispatch through the linked Baileys session without external per-recipient sandbox limits.
