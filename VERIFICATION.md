# Redesign verification matrix

Security Officer demo separation: local database contains Divyansh Khatri as a regular officer and `demo-security-officer` as the demo officer. Legacy seeded SOS, incident, hazard, community, and metric rows were marked `demo_only` without deleting records. HTTP tests confirm that regular officers see empty seeded feeds and cannot dispatch a seeded incident, while the demo officer sees reference data. The running API accepted the demo login and returned 1 visible incident, 3 community reports, and 3 hazards; the browser showed the demo label and reference incident stream. Frontend build and tests pass. This does not yet establish full college isolation for all operational records.

System Admin college scope: local bootstrap admin `suraksha-admin-001` was assigned the college name supplied by the user. Staff endpoints now scope directory, overview, create, and account edits to the administrator's college; automated HTTP tests check that another college's accounts are hidden and cannot be edited or created through a mismatched request. System Admin now lands on Home with a college overview and campus map. Map location is public geographic context, not a verified indoor campus plan.

Current direction supersedes the login-role update below: role selection now belongs to signup only. Signup validates and stores the requested staff role on a disabled account pending administrator approval; login uses ID/password and the approved stored role. Tests verify missing/unsupported signup roles, stored role, blocked pending access, and the absence of a login role selector.

Latest login update: the user requested role selection during sign-in. Login now requires a staff role plus ID/password, with role preselection from landing workspace links. Frontend tests check required selection and the submitted role; backend tests verify that a mismatched role is rejected. Prior ID-only UI notes below are superseded.

Account access update: separate login/signup/recovery pages render in the browser. Login contains only ID/password. Backend HTTP tests cover profile validation, signup pending approval, ignored public role escalation, administrator approval, ID-only sign-in, mobile recovery, wrong/expired/replayed codes, retry limits, old-session revocation and missing SMS configuration. Twilio credentials and Verify Service SID are absent locally, so real SMS delivery remains unverified and unavailable until configured. The verification provider is mocked only in automated tests.

Personnel login separation: production frontend build passes. Browser inspection on the local preview confirms the landing page has no credential fields and its navbar Personnel access link navigates to `/login`, rendering four staff roles, Staff ID, Password and Sign in. Existing backend credentials and role checks are retained. A refreshed `/workspace` displays sign-in because sessions remain memory-only, as before.

Scope update: the user has removed the POSH Committee module. Its role, portal and associated features are no longer required and must not be restored. Existing confidential records are preserved, not reassigned or deleted. The system now has four active staff roles.

The redesign is not yet certified complete. This records observed evidence and outstanding scope, rather than treating a successful build as proof of every workflow.

Latest scope change: the user requested removal of the four public hero actions and their features. Public SOS, reporting, SafeWalk and voice/shake pages and the floating public SOS action have been disconnected from the website. Earlier public-flow evidence below is historical, not a requirement to restore them. Authorized staff modules and backend APIs remain available.

| Requirement | Evidence | Outstanding |
| --- | --- | --- |
| Website/video inventory before changes | DESIGN.md records sampled video timestamps, visual hierarchy and motion mapping; live reference hero/scroll inspected | Video analysis is sampled, not every frame; exact reference easing/durations are not established |
| Original Suraksha identity | Existing shield, safety copy, palette tokens, original feature artwork and shield bridge | Full final reference comparison |
| Landing motion | Hero entrance/recession, word reveal, horizontal cards, artwork loops, shield bridge, role-card reveal and FAQ | Complete desktop/mobile/tablet continuous-sequence review |
| Five credential roles | Browser sign-in/render for all five in isolated preview; HTTP role tests | Real initial staff provisioning is an administrator action; no demo credential fallback |
| System Admin | Dedicated directory/create/reset/role/disable controls; HTTP guards and revocation tests | Browser mutation verification beyond rendering |
| Security/QRT | Browser dispatch and full accepted→en route→arrived→resolved lifecycle; HTTP ownership/history/duplicate tests | Browser rejected reassignment |
| POSH | HTTP confidential filtering, persisted edits and redacted status export; browser records render | Browser note/findings save and export download |
| Estates | Browser task create/resolve/persistence and mobile reflow; HTTP role/duplicate tests | Complete tablet review |
| Public reporting/SafeWalk | Account-free browser entries, mobile SafeWalk, actual report acknowledgement/error handling | Full browser report submission, attachments are metadata-only in inherited wizard |
| SOS | Immediate overlay, visible public entry, scrollable content, mocked sending/error/StrictMode/focus tests | Real message delivery not exercised; inherited geolocation/responder fallback content needs review |
| Existing voice/shake | Public controls render; browser safe shake simulation verified; eight shake tests and microphone lifecycle test pass | Real device speech/motion behavior |
| Dialogs/navigation | Browser Escape/focus restoration for notifications/settings/dispatch/mobile menu, visible focus CSS | Full keyboard traversal and screen-reader review |
| Loading/error states | Lazy modules, accessible skeletons, retry boundary; browser security tabs render | Other role tabs and forced render-failure browser check |
| Reduced motion | MotionConfig/hooks/CSS fallbacks; tests verify visible static workspace and no hero rotation timer | Full rendered OS-preference test |
| Responsive | Desktop roles; mobile landing/SafeWalk/estates/menu; tablet overflow check | Remaining role/module sizes and contrast audit |
| Build/tests | Production build; 17 frontend tests; six backend tests; whitespace checks | Re-run after final edits |
| Runtime | Main frontend localhost:3000 and backend localhost:5005; isolated preview 3001/5006 | Final service and dependency audit |

All browser mutations so far used the in-memory preview database. No real staff identities or live messages were created for verification. The initial preview credentials expire when its process stops and are never accepted by the main database.
