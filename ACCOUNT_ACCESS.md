# Account access

- `/login`: ID and password only. The server determines the account's approved role.
- `/signup`: choose System Admin, Security Officer, QRT Responder or Estates Admin, then enter name, ID, mobile number including country code, email, college, password and confirmation. The requested role is saved with the disabled account awaiting approval. System Admin reviews or changes the requested role and clicks Approve account in Staff & permissions. Public signup cannot grant dashboard access.
- `/forgot-password`: request an SMS code on the registered mobile, then submit the code and a new password. Codes expire after ten minutes, requests and checks are limited, successful reset revokes existing sessions, and a request cannot be reused. Existing records without a mobile number need administrator assistance.

## SMS configuration

Set these variables in the backend environment and restart the backend:

```env
TWILIO_ACCOUNT_SID=your_account_sid
TWILIO_AUTH_TOKEN=your_auth_token
TWILIO_VERIFY_SERVICE_SID=your_verify_service_sid
```

Create a Verify Service in Twilio and enable SMS delivery for the countries you serve. The implementation uses the installed Twilio SDK and its Verify service; no OTPs are returned to the browser or logged. If configuration is missing, recovery reports that SMS recovery is unavailable. No SMS messages are sent by automated tests; the HTTP test injects a fake verification service.

Provider setup: [Twilio Verify Node/Express guide](https://www.twilio.com/docs/verify/quickstarts/node-express).

The new database columns are additive and nullable for existing contact details. Staff administration is scoped by college name. Other modules that use campus data require their own college scoping before the project supports full campus isolation.

## College-scoped System Admin

System Admin staff management reads the admin's college from the database on each request. The directory, account overview, approvals, role changes, disables, and password resets are limited to matching college names. New accounts created by an admin inherit that college. An admin without a college cannot manage staff. The first local admin (`suraksha-admin-001`) is assigned to BMS Institute Of Technology And Management. Future bootstrap accounts require a college name as the fourth argument to `provisionStaff.js`.

The System Admin home page displays a map centered on BMS Institute of Technology and Management using OpenStreetMap. It shows the campus location, not verified building boundaries or emergency locations. Other colleges need verified map coordinates before a map can be shown. Existing historic records without a college are excluded from college-scoped administration until assigned by a trusted migration.

## Security Officer reference account

The local `demo-security-officer` account is marked as a demo account. Its seeded SOS alerts, incident, hazards, community feed, and sample analytics are segregated using `demo_only` data flags. Regular staff accounts, including Divyansh Khatri's, read the live data set and do not receive seeded records. The frontend no longer inserts reference hazards or community reports when an API request fails. Static analytics, SafeWalk, and rescue planning demonstrations are withheld from regular Security Officer accounts until verified live data is available. Demo accounts cannot send SOS alerts or dispatch responders. The demo account is labeled in navigation and on the incident monitor.
