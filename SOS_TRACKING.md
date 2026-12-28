# SOS location sharing

The existing application is a browser app. It requests foreground location permission through the browser. Browsers cannot guarantee background GPS updates, especially when a device is locked. Native mobile background permissions and a native sender require a mobile app integration.

## Local setup

Install dependencies with `npm install`, `npm --prefix backend install`, and `npm --prefix frontend install`. Run `npm run dev` from the repository root. Open the frontend URL printed by Vite. Use localhost or HTTPS for browser geolocation.

Google Maps requires a Maps JavaScript API key with billing and appropriate referrer restrictions. Set `VITE_GOOGLE_MAPS_API_KEY` in `frontend/.env.local` and restart Vite to use it. Without a key, the interactive map uses OpenStreetMap tiles. Both providers receive map viewport requests. Review their terms before deployment.

## Try the workflow

1. Sign in as a staff user in one browser. Open SOS sharing, request location permission and select Share location and start SOS. Keep that page open.
2. Sign in as a Security Officer in another browser and assign the new SOS to a QRT account.
3. Sign in as that QRT account in a third browser. The map shows the assigned SOS and updates when the sender's GPS changes. A fresh GPS reading is requested every ten seconds while the page is running.
4. Mark the assignment arrived and resolved, or cancel sharing on the sender page. Location history is deleted and the map stops displaying the location.

`node --test backend/security/tracking.test.js` runs an isolated database and WebSocket workflow test. `npm --prefix frontend run build` checks the frontend build.

## API and deployment

Authenticated staff can start sharing with `POST /api/tracking/start` and explicit `consent: true`, latitude, longitude and optional accuracy. The owner can update with `POST /api/tracking/:id/location` and cancel with `POST /api/tracking/:id/stop`. `GET /api/tracking/mine` recovers the owner's active session. Only an assigned QRT responder can read `GET /api/tracking/:id/latest` or `/history` while the SOS is active. History is deleted on cancellation or resolution.

The `/api/tracking/socket` WebSocket accepts the staff session token in its first message. It sends change notifications to authorized clients, which fetch locations through the authenticated API. The map marks updates stale after 30 seconds and offline after 90 seconds or on socket disconnection.

Use HTTPS and WSS in deployment. Configure `TRACKING_ORIGIN` to the exact frontend origin when the API is hosted separately. The browser must be able to reach the API and WebSocket through your reverse proxy. Existing legacy SOS alerts without a consented tracking session cannot provide live coordinates.
