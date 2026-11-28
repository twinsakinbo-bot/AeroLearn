# P1 independent acceptance

Verify the final exact draft PR head and repeat Dan's accepted **100 original + 7 supplemental** checks from PR #7. Those checks and all earlier P0 protections remain the regression baseline. Record actual outputs rather than treating these criteria, screenshots or engineering CI as independent approval.

Use only synthetic schools/adult staff and disposable local accounts. Do not enter student data, contact any school, enable a provider, deliver email or publish draft Mathematics.

| ID | Acceptance criterion |
|---|---|
| S01 | `/schools` is default-off; missing preview flag, missing/different mode or production hosting cannot enable public/private routes. Closed gates make no backend request. |
| S02 | Header/hero use AeroLearn identity and the exact Nigerian secondary-school revision message; CTA goes to the form without requiring an account. |
| S03 | Layout is readable at 360px and 1280px, with no document overflow, clipped form controls or unlabelled illustrative data. |
| S04 | Keyboard skip, links, native FAQ, fields, checkbox and submit all work; focus is visible and headings/landmarks are logical. |
| S05 | Text/controls have readable contrast in light/dark themes and motion-reduction preference introduces no lost content. |
| S06 | Benefits for administrators, teachers and students match accepted capabilities. Teachers are not promised activity-authoring authority. |
| S07 | Availability/material review, formative/trusted distinction and manually approved licensing/renewal are clear. |
| S08 | No invented customers/testimonials/logos/statistics, pricing approval, exam endorsement, guarantees, AI availability or trusted shared assessments. |
| S09 | Walkthrough and optional pilot remain proposals requiring school/owner/privacy/content agreement; request creates no booking or charge. |
| S10 | Only school, enumerated adult staff role, institutional email and optional WAT time are collected, with no student/name/phone/upload/message field. |
| S11 | Adult/no-student declaration is required. Notice says preview/synthetic only, private review, no email/account/marketing list, expiry and maintenance. |
| S12 | Both client and server reject missing/invalid fields, student role, personal mailbox, markup/controls, extra keys and excessive lengths. Domain/declaration are not labelled verified identity. |
| S13 | Optional time handles WAT explicitly, invalid calendar/past/>90-day/new requests fail, and no confirmed appointment is implied. |
| S14 | Cross-site/missing-origin requests, non-JSON and query-string payloads fail before storage; honeypot cannot produce a stored request or delivery claim. |
| S15 | A streamed body over 4 KiB is rejected even with a false Content-Length; no raw errors/input are exposed. |
| S16 | Missing hash secret, DB switch/counter outage and invalid receipt fail closed; actual form shows an understandable recoverable error. |
| S17 | Saving disables submission/fields, exposes an accessible busy state and cannot double-submit by repeated clicks. |
| S18 | Successful save says preview only, no email and no booking; no automatic reply or navigation to an external service occurs. |
| S19 | Lost response followed by identical retry creates one row and one set of counters; changed payload with the same UUID conflicts. |
| S20 | Transactional network 5/hour, mailbox 3/WAT-day and global 50/WAT-day caps survive direct service RPCs, multiple schools and concurrent last-slot requests. |
| S21 | UTC/server/client timezone changes do not change the intended WAT daily quota; raw IP/headers/cookies/keys do not enter storage or review. |
| S22 | Private schema tables have RLS, no client DML/usage or public policies; client submission RPC and direct private REST reads fail. |
| S23 | Real local Supabase JWT review works only for the live owner-controlled operator; legacy admin, school admins, teachers, learners and retail users are denied. |
| S24 | Operator revocation with the same JWT immediately blocks review/deletion; operator UI clears contacts on refreshed denial/error/identity change. |
| S25 | Private view has loading, empty, error, restricted and populated states, WAT timestamps, 25-row bounded pages and no unrestricted export or outreach action. |
| S26 | Operator deletion is explicit/idempotent and retains only minimal contact-free audit/tombstone. A delayed retry cannot recreate erased details. |
| S27 | Expired requests are excluded immediately; explicit purge physically removes expired contacts/counters/tombstones and >90-day audit. Daily maintenance/backup gate is documented honestly. |
| S28 | Public page/receipts and private responses are no-store/noindex as appropriate; contacts do not enter query strings, browser storage, logs, public reports or teacher DTOs. |
| S29 | No new analytics, remote media, mailer/webhook/delivery worker, live provider or school outreach runs; all captured screenshots/data are synthetic. |
| S30 | New migration follows the thirteen accepted migrations, defaults off, does not backfill/modify retail, licensing, finance or question publication. Rollback disables collection without destroying those records. |
| S31 | Guarded Windows setup accepts this branch, continues to reject production/hosted endpoints and inherited secrets, ordinary Start keeps P1 off, explicit local `schools` enables dry-run only, and stop/purge work. Actual Windows execution is recorded separately from Linux/PowerShell parsing. |
| S32 | Complete CI and local real Supabase, SQL, deterministic concurrency, browser, retail and unchanged provider regression assertions pass. Record exact SHA, jobs, commands, limitations and repeat the full accepted 100+7 baseline independently. |

No acceptance in this checklist authorizes deployment, main merge, spending, outreach, live provider execution or content publication. Request owner approval only after independent verification.
