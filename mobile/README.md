# Suraksha — Campus Women's Safety App

Student mobile application built with **React Native + Expo (TypeScript)**, **Expo Router**, **Reanimated**, and **Gesture Handler**.

## Features
- **Student Login & Registration**: Student Name, Student ID, and Phone Number with tokens stored in `expo-secure-store`.
- **One-Tap SOS**: 3-second countdown with Cancel, haptic/vibration feedback, live GPS sharing until resolved, and fallback to send even if location is unavailable.
- **SOS Status Tracking**: `Sending` → `Delivered` (after server confirmation) → `Acknowledged` → `Responder on the way` → `Resolved`.
- **Call Security & Offline Fallback**: Direct call to campus security; when offline, offers Call or a pre-filled emergency SMS.
- **Incident Reports & Anonymous Mode**: Description, GPS/manual location, photo/video attachment with EXIF metadata stripped, and status tracking.
- **Push Notifications**: Local/push alerts for SOS status changes.
- **Safety Map**: Interactive campus map with security-verified hazard markers.
- **Offline Emergency Contacts**: Stored locally in `SecureStore` and notified via SMS with a location link during SOS.
- **Safety Tips**: Available in **English**, **हिन्दी (Hindi)**, and **ಕನ್ನಡ (Kannada)**.

## Running Locally
```bash
npm install
npx expo start -c
```

## Connecting the Security Website Backend
All mock API calls are isolated in `src/services/`:
- `src/services/mockApi.ts` (Auth: `login`, `register`)
- `src/services/sosApi.ts` (SOS: `sendSos`, `updateSosLocation`, `getSosStatus`, `resolveSos`)
- `src/services/reportApi.ts` (Reports: `listReports`, `submitReport`)
- `src/services/mapApi.ts` (Map: `getVerifiedHazards`)

Replace the mock implementations in these files with `fetch` calls to your security website's endpoints.

## Building Android APK & iOS with EAS
```bash
npx eas-cli@latest login
npx eas-cli@latest build -p android --profile preview
npx eas-cli@latest build -p ios --profile preview
```
