# Suraksha design and motion inventory

Current account forms: staff role selection appears on signup with profile details. Login asks only for ID and password. Requested roles require System Admin approval before access. This supersedes earlier notes about choosing a role at login or omitting it from signup.

Account access now has separate `/login`, `/signup` and `/forgot-password` screens. Login asks only for ID and password, with the server selecting the authorized role. Signup collects profile and college/contact details, then waits for System Admin approval. Password recovery uses SMS verification. See ACCOUNT_ACCESS.md for provider configuration and legacy-account limitations. This supersedes the earlier login workspace selector.

Personnel access now opens a dedicated `/login` page. The landing page no longer contains a workspace selector or credential form. Feature/workspace links preselect the appropriate role on login; successful sign-in opens `/workspace`, and sign-out returns to `/login`. The sign-in page reuses the existing palette and responsive controls, with native keyboard-accessible role radios and a home link.

Current default palette follows the live UMANO reference: hero orange #FF692E, hero ink #140906, dark sections #0A0D12, paper #FAFAFA, navigation #F5F5F5, body ink #181D27, muted text #535862 and warm artwork #EDE7DB. Colors were read from rendered reference elements. Suraksha's supplied logo and semantic emergency red remain distinct. Added UMANO orange to the local palette switcher and migrated its preference key so old teal selections do not override the new default. Browser confirmed the exact hero background/text, paper and dark-section values. Build passes.

Latest user direction: POSH Committee was removed entirely from the active website. The role, portal, landing feature, navigation, notifications and report-flow references were removed. Four staff roles remain. Existing complaint records are retained as inaccessible legacy records; the old module API returns 410 rather than transferring confidential records to other roles. Prior committee implementation and verification notes below are historical.

Latest user direction: removed the public Send SOS, Report an incident, Request SafeWalk and Voice & shake SOS action row, its public pages, and the floating public SOS control. Staff functionality remains separate. Prior public-access implementation notes below are historical and must not cause these controls to be restored.

## Sources and inspection limits

Additional recording inspection: 17–21s at 2fps (eight frames, both pages reviewed). At 17s the first artwork is visible while the next is blank; its task card enters from above by 17.5–18s. By 19.5s a second task overlays the first, while the dot artwork changes progressively. Horizontal displacement continues through 20.5s. The compact navigation shows progress markers. Suraksha adapts that indicator as decorative bars synchronized with horizontal progress, preserving the earlier requirement to remove navigation arrows. This remains sampled analysis rather than full 30fps coverage.

Reference website https://umanodesign.studio/

The supplied recording `20261227-1808-09.8679859.mp4` is 48.8 seconds, 1918 × 992, 30fps. Overview frames were inspected at 0, 6.27, 12.5, 18.77, 25, 31.27, 37.5 and 43.77 seconds. This is sampled analysis, not a claim to inspect every frame. Timing below is proposed implementation timing unless explicitly described as a recording timestamp.

Blood Browser is unavailable. In-app browser access was enabled and the live reference hero and scroll statement were inspected. They confirm the saturated hero, floating navigation and progressive text contrast. Reference mobile, keyboard and reduced-motion behavior have not yet been established.

## Visual inventory

| Pattern | Evidence | Suraksha adaptation |
| --- | --- | --- |
| Centered floating pill navigation | 0–43.77s | Existing branded pill header, role workspace links, visible keyboard focus |
| Saturated hero with heavy display type | 0s | Suraksha palette tokens, campus safety copy and original dashboard illustration |
| Rounded hero exit | 6.27s | Scroll-driven recession and rounded exit into paper surface |
| Progressive word contrast | 12.5s | Existing statement with individually revealed words |
| Pinned horizontal feature cards | 18.77–25s | Scroll sequence with original alert, community, privacy and map artwork |
| Neutral artwork surfaces and compact captions | 18.77–25s | Palette-sensitive artwork surfaces and readable captions |
| Dark section and large central graphic | 31.27s | Suraksha workspace section with original role cards |
| Tilted cards crossing large headings | 37.5s | Staggered role-card entrances with restrained hover tilt |
| Expanded FAQ surface | 43.77s | Semantic accordion with animated height and hidden collapsed content |

Existing supplied reference markup gives 487px card width, 33px gap, 13px artwork radius, 20px/700 titles and 18px/500 body text. These values describe that captured state only. Suraksha uses responsive dimensions and its existing Bricolage Grotesque and Plus Jakarta Sans fonts.

## Motion mapping

| Trigger | Target | Start → end | Duration / delay | Easing | Repeat / scroll | Mobile | Reduced motion |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Page mount | Hero lines | y65, transparent → y0, opaque | .9s / .12s stagger | cubic-bezier(.22,1,.36,1) | Once | Smaller type | Immediate |
| Page mount | Hero preview | y100, .92 scale → natural | 1.1s / .25s | Same | Once | Responsive illustration | Immediate |
| Vertical scroll | Hero | Scale1 → .87, radius0 →72px | Scroll-driven | Quadratic progress | Reversible | Normal document flow | Static |
| Vertical scroll | Intro words | Opacity .14 →1 | Scroll-driven | Linear | Reversible | Word reveal | Fully visible |
| Vertical scroll | Suraksha shield bridge | Scale .65 →1.25 →.85, rotation -14 →8deg, y90 →-90 | Scroll-driven / no delay | Piecewise linear | Reversible; 170vh section with sticky inner surface | Static, 580px section | Static, no sticky scroll |
| Section entry | Feature cards | y110–176, ±8deg → neutral | Scroll-driven / index stagger | Clamped progress | Reversible, then horizontal | Native swipe | Static native scroll |
| In view | Role cards | y160, rotated → visible | .85s / .13s stagger | cubic-bezier(.22,1,.36,1) | Once per viewport entry | Single column | Immediate |
| Workspace navigation | Page content | y14, opacity0 → visible | .28s / 0 | Shared motion token | Each tab | Same | Immediate |
| Pointer/keyboard | Buttons and inputs | Rest → lift/focus ring | .16s / 0 | Ease-out | Interaction | Press feedback | Focus only |
| Open/close | Notifications | Right24, opacity0 → visible | .24s / 0 | Ease-out | Each open | Full-width sheet | Immediate |
| Loading | Skeleton | Surface gradient moves | 1.4s / 0 | Linear | While loading | Same | Static surface |
| Alert | SOS status | Ring expansion | 2s / 0 | Ease-out | While active | Same | Static urgent border |
| FAQ toggle | Answer | Height0, opacity0 → auto,1 | .35s / 0 | Ease | Each toggle | Same | Immediate |

Custom cursor remains removed in accordance with the user's earlier instruction. Emergency submission must remain independent of animation completion.

## Architecture and implementation plan

The frontend uses React 19, TypeScript, Tailwind 3, Vite and Framer Motion. `App.tsx` selects modules with React state. `PortalGateway` contains landing sections and demo role selection. `ReferenceMotion` implements word reveal and rotating copy. Existing modules supply dispatch, POSH, estates/prevention, analytics, infrastructure, reporting, SafeWalk, Agnes, SOS, notifications and WhatsApp.

1. Reuse the existing palette system, add shared spacing/radius/shadow/motion tokens and apply them to forms, cards, tables and navigation.
2. Add a reusable accessible workspace transition and loading surface, then connect existing reporting and SafeWalk entry points.
3. Improve notification sheet semantics, focus management and entry/exit motion.
4. Verify the build and current routes with the available local browser, including responsive and reduced-motion behavior.
5. Record gaps in role authentication, server authorization and missing QRT functionality separately from visual verification.

## Workflow findings before editing

### Access integration in progress

Estates now uses a persisted maintenance workspace with source hazard records, open/active counts, task ownership, work notes and open/in-progress/resolved statuses. An additive maintenance_tasks table preserves existing hazards. Task changes synchronize the hazard status without inventing a new lumen measurement. Duplicate active tasks are rejected. HTTP tests cover role denial, creation, duplicate prevention and status persistence through hazard resolution. Removed unused hardcoded QRT unit selection from officer dispatch; the route proposal and actual responder account determine displayed assignment details. Build/backend tests pass; TypeScript passes after unit-selector cleanup. New estates workspace browser verification is outstanding.

Committee module now loads real authorized records, persists notes/findings/escalation flags and supports Under review, Inquiry, Resolved and Escalated states. An additive committee_updates table keeps original records intact. Submitted narratives remain visible to committee users. Removed unsupported zero-knowledge/AES storage and digital-signature claims from this interface. HTTP integration covers forbidden officer edits and persisted committee note, findings, status and escalation retrieval. No live cases were edited in verification. Authenticated browser rendering of the revised portal remains outstanding.

System Admin now uses a dedicated staff directory rather than the estates prevention module. Added guarded staff list/create/update APIs, five-role selection, account enable/disable and password reset. Password hashes never appear in directory responses. Changes revoke existing sessions; self-access mutations are rejected. An additive disabled column preserves existing user records. Disabled responders are excluded from assignment choices. HTTP tests verify non-admin denial, account creation, password-field omission, self-disable protection, session revocation on disabling, disabled-login denial and unsupported-role rejection. Build and tests pass; authenticated rendering remains to be verified with provisioned staff credentials.

Additional source guards now restrict SOS management to officers, hazard clearance to estates, aggregate analytics to staff, gateway management to System Admin, rescue planning to officers and POSH triage to committee members. Incident GET requires staff and separates confidential cases from officer/estates listings; public POST remains available and validates category/description. HTTP tests now verify anonymous listing denial, system-admin raw-record denial, confidential filtering and public report submission. UI notification filtering hides POSH examples from other roles.

Landing has account-free Send SOS, Report an incident and Request SafeWalk entry points. Public forms reuse existing modules without student login. Officer workspace polls persistent assignments and displays response progress. Public browser checks and live-server restart remain outstanding; these findings describe source and isolated HTTP tests rather than the currently running backend process.

QRT assignments now persist in an additive `qrt_assignments` table, including a minimal emergency snapshot, Agnes deterministic rescue proposal and status history. Security Officers can list provisioned responders and create assignments. QRT accounts list only their assignments; updates enforce assigned→accepted/rejected→en route→arrived→resolved, with optimistic status checks. The dedicated responder screen polls its own assignments and exposes route waypoints and response actions. Dispatch modal persists to the API before showing success.

`node --test backend/security/staffFlow.test.js` passes against an isolated in-memory database. It covers real HTTP credential login, legacy demo credential rejection, anonymous/system-admin POSH denial, committee POSH access, cross-role assignment denial, cross-responder isolation, invalid lifecycle denial, all response transitions, history persistence and logout revocation. No live database or notifications are used. Browser checks of these authenticated screens and integration of progress into the main officer stream remain outstanding.

Credential sign-in is now wired in source: legacy synthetic-token login and offline success fallback were removed. Staff credentials require a scrypt hash and an assigned supported role; old plaintext demo passkeys cannot authenticate. POSH route middleware requires a valid POSH staff session. Frontend has five role choices, ID/password fields, pending/error feedback and in-memory token transport. Logout revokes the session. Provision new staff with `SURAKSHA_STAFF_PASSWORD` (12+ characters) and `node backend/scripts/provisionStaff.js <id> <name> <role>`; existing IDs are refused without changes. No real accounts were provisioned during implementation. Backend restart and HTTP integration verification remain outstanding. Other legacy endpoints are not yet fully guarded. QRT workspace is explicitly unfinished rather than exposing unassigned rescue data.

`backend/security/staffAccess.js` now defines exactly five staff roles, salted password hashing through Node scrypt, opaque expiring/revocable sessions, authentication and role middleware, and assignment ownership policy. Its five isolated Node tests pass. This module is not yet wired into the legacy login/routes; live authorization remains incomplete. Existing database records have not been migrated or removed by this addition.

The checkout uses demo identities and four staff role IDs (`officer`, `posh`, `admin`, `superadmin`). `UserRole` additionally contains `student`. It has no dedicated QRT dashboard or server assignment isolation. Backend authentication returns a synthetic token and verify only checks header presence. These are functional gaps that prevent a claim that five-role access or POSH confidentiality has been verified.

## Implemented changes and verification

- Added `WorkspaceTransition` with reduced-motion handling and `LoadingSurface` for lazy-loaded reporting and SafeWalk screens.
- Added reporting and SafeWalk navigation for the security workspace and connected SafeWalk's SOS callback to the existing emergency takeover.
- Added shared control, panel, spacing, shadow and motion tokens, visible focus rings, table feedback, responsive form behavior and static reduced-motion fallbacks.
- Added notification drawer entry/exit motion, dialog semantics, Escape dismissal, focus trapping, focus restoration and scroll locking.
- Frontend TypeScript and Vite production build pass. `git diff --check` passes. Vite reports the existing main bundle remains above its 500kB warning threshold.
- The browser permission gate denied localhost access. Runtime route rendering, screenshots, responsive behavior, focus cycling and reduced-motion rendering remain unverified.
- No real SOS was submitted and no external WhatsApp message was sent during these checks.
- Full five-role workflows, QRT isolation and confidential POSH authorization remain incomplete in the current project. The POSH route currently selects all case records without role middleware. A visual redesign cannot establish that invariant.

## Browser verification after permissions enabled

- Added committee-only redacted status export. It deliberately omits names, locations, narrative, notes and findings; HTTP tests verify omitted fields and unauthorized denial. Browser download remains to be checked.
- Browser verified the complete QRT response lifecycle through resolution in the isolated preview, with each next action appearing only after the prior update succeeded.
- Browser inspected the public voice/shake page and ran safe Simulate Shake. It displayed pattern verification and explicitly prevented emergency dispatch in Test Mode. No console errors appeared; no microphone permission was requested or live sensor enabled.

- Added reduced-motion component tests for immediate visible workspace content and a static hero phrase without rotation timers. Removed the remaining blur entrance under reduced motion. All nine component tests plus eight shake tests pass (17 frontend tests).
- Horizontal card progress now appears as decorative bars in the compact header, synchronized to scroll and hidden outside the sequence. No navigation arrows or custom cursor were added.

- Restored account-free voice/shake controls in a dedicated lazy-loaded public page. New visitors must enable shake detection; saved explicit preferences remain supported. Voice listening starts only on user activation, stops after a trigger, prevents duplicate phrase dispatch, and releases microphone tracks even when permission resolves after unmount.
- Added microphone lifecycle test (no request before enable; late stream stopped on unmount). All seven component tests and eight shake tests pass. Shake countdown now uses shared dialog focus/cancellation behavior. Real device speech/motion testing remains outstanding.

- Browser confirmed WhatsApp dialog opens/exits and restores focus, then checked dispatch dialog Tab/ Escape/focus restoration. No console errors were observed.
- Browser traversed lazy-loaded Community, Infrastructure, Reporting, SafeWalk and Analytics tabs, confirmed module content rendered and no console errors appeared. Main bundle is now 494.58kB and the Vite size warning is gone.
- VERIFICATION.md now maps the full requested scope to evidence and explicitly lists incomplete checks/features. It is not a completion certificate.

- Split staff workspace modules into lazy-loaded chunks using the existing accessible loading surface. Landing no longer eagerly bundles all operational dashboards.
- Added reusable `useDialogFocus` for Escape, focus trapping/restoration and scroll locking. Applied it to WhatsApp settings, QRT dispatch and origin-report dialogs. Added dialog names, close labels, responsive scroll bounds and restrained entrance motion. WhatsApp now supports exit animation because its presence boundary stays mounted; reduced motion uses zero-duration transitions. Browser checks of these latest dialog changes remain outstanding.

- Added persistent public SOS access while scrolling landing and public form screens; it appears independently of decorative section animation.
- Assignment creation now rejects a second active assignment; QRT resolution updates the linked incident/SOS status. Backend tests verify duplicate denial and linked incident resolution. Confidential classification now matches incident-list filtering.
- Browser verified the new EstatesWorkspace in isolated preview: task creation, count changes, hazard resolution and persistence after navigating to Infrastructure and back. At 390 × 844 the document width was 382px (no page horizontal overflow) and the cards/forms reflowed to one column. No real records were changed.

- Submission audit found false offline report success and duplicate SafeWalk SOS paths. Reporting now requires successful server acknowledgement, shows the actual case ID and exposes submission failure with retry. SafeWalk escalation now opens the existing SOS overlay once rather than also directly sending a duplicate request; its timer state updater no longer performs dispatch side effects.
- Added StrictMode SafeWalk timeout test: exactly one callback after missed check-in, no direct SOS API call, and no repeat escalation after another timeout period. All six component tests and eight shake tests pass. Production build passes after submission/escalation changes.

- Added explicit isolated preview server script using in-memory SQLite, random ephemeral credentials, and disabled outbound SOS messaging. It runs separately on API 5006/frontend 3001; no preview accounts enter the real database.
- Browser verified credential sign-in and authenticated desktop rendering for all five roles: System Admin directory, POSH records, Estates prevention, Security dispatch, and QRT assignments.
- Browser dispatched a test incident to the provisioned QRT account, signed in as that responder, verified route/assignment visibility and accepted the assignment. UI changed from Assigned to Accepted and offered En route. All writes were to the isolated preview database.
- This exposed a remaining mismatch between the officer detail's hardcoded base/unit and actual authorized responder identity; correction is in progress.

- Confirmed live backend health at localhost:5005 and anonymous assignments request returns 401. Backend watch process has loaded the new route guards.
- Replaced two duplicate repository Vite processes with one Vite 6.4.6 process bound to 127.0.0.1:3000. Frontend is available at http://localhost:3000/.
- Re-ran all 13 frontend tests and six backend tests successfully.
- Browser verified five role options, labeled credential form, public reporting category screen, public SafeWalk entry and return navigation. SafeWalk at 390 × 844 renders with document width equal to viewport width (390px), no horizontal overflow. Did not start the auto-SOS timer.
- Live authenticated browser checks still require provisioned staff accounts. No identities were inserted into the real user database for verification.

- Added isolated Vitest/Testing Library SOS tests with mocked dispatch and triage APIs: closed state, immediate pending/received states, network failure, Escape/focus/scroll restoration, and StrictMode single-dispatch/reopen behavior. All 5 pass without external notifications.
- Fixed duplicate dispatch under React StrictMode effect replay with a per-opening guard.
- `npm test --prefix frontend` runs the 5 component tests and existing 8 Node shake-detector tests; all 13 pass.
- Applied compatible dependency audit fixes, including Vite 6.4.6. Frontend audit reports zero vulnerabilities; production build passes. Runtime UI testing against the updated dev-server dependency still needs confirmation after server restart.

- Feature button keyboard focus now synchronizes the pinned section's vertical progress or native horizontal scroll, keeping the focused card visible. Verified Tab from the first to second and third feature controls; second card opacity was 1 and left edge 56px in the viewport.
- Runtime reduced-motion preference changes now refresh the landing scroll calculations.
- SOS takeover now appears immediately, scrolls on short screens, manages dialog focus and keyboard dismissal, removes confetti, and reports sending/received/unconfirmed states from the existing request outcome. Closing is labeled as closing status rather than canceling an already sent alert. Dispatch still occurs immediately on open.
- SOS runtime verification remains outstanding: no live alert or external message was sent for visual checks. Existing hardcoded responder/location fallback content remains a functional limitation.

- Added `SafetyBridge`, an original logo-led transition from the horizontal cards into the dark role section, adapting the recording's oversized brand moment. Desktop screenshot confirms shield and readable statement render. Tablet/reduced motion remove sticky behavior and shield transforms.
- Checked tablet 768 × 1024 document geometry after reload: document width 760px versus viewport 768px, with no page-level horizontal overflow. Screenshot inspected access/FAQ layout at restored scroll position; this is not a claim to verify the complete tablet sequence.

- Added workspace error recovery with retry while retaining navigation, and a global Framer Motion user reduced-motion configuration.
- Mobile navigation now locks body scroll, traps keyboard focus, closes on Escape and restores the menu button focus. Closed navigation is hidden from keyboard access. Open/close and focus restoration were verified at 390 × 844 on the prevention workspace.
- Inspected committee and estates/prevention desktop rendering. Converted committee case selectors to semantic buttons and labeled note, findings and legal escalation controls.
- Removed the development palette overlay from operational workspaces after a rendered check showed it obstructed logout. Verified logout returns to landing after the fix.
- Frontend build and whitespace checks pass after these changes. Existing main-bundle size warning remains.

- Connected the existing Agnes rescue planner with a lazy-loaded sidebar destination and the dispatch dashboard's Agnes action. This exposes the existing planner; it does not implement server dispatch or assignment persistence.
- Workspace entry and navigation now return to the top and focus the page heading for keyboard and screen-reader orientation.
- Verified desktop security workspace, loaded Agnes planner, incident category form and SafeWalk origin/destination form render. Did not start SafeWalk or submit SOS during these checks.

- Inspected the live reference and local desktop landing page.
- Inspected the local landing at 390 × 844 and entered the security workspace.
- Verified notification open, dialog focus, Escape dismissal and focus restoration to the Notifications button.
- Collapsed the development palette picker so it no longer covers the hero artwork; retained all palette choices.
- Fixed notification focus resets caused by changing parent callbacks.
- Reset card entrance variables when switching to small screens or reduced motion; made introductory text fully visible on small screens and with reduced motion.
- Production build passes after palette, drawer and card fixes; final introductory CSS change still needs a fresh rendered check.

The current changes are partial progress toward the requested redesign. All module, tablet, keyboard and reduced-motion checks and full reference comparison remain outstanding. Functional authorization work is also outstanding. Earlier permission-denied entries above describe the previous session only.
