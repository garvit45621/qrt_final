# Redesign verification matrix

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
