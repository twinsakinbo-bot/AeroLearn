# P1 school partnership preview

S01 rendering supplement: [root cause, before/after browser evidence, exact independent assertions and final verification instructions](p1-s01-rendering-fix.md). The private page's URL remains unchanged; its server gate now precedes the client account shell. Disabled pages serve a static informational unavailable view rather than relying on a streamed 404 marker. Disabled API operations remain 404. No policy or data migration changes.

## Accepted baseline and page inventory

The owner approved PR #7 at **`2b293a4819c15e940d2b17c8bb627c463149f14c`**, reporting OpenBot zero outstanding findings and Dan's 100/100 original plus 7/7 supplemental checks. The exact head and ten green checks were verified before merge **only into `integration/p0-a-waec-staging`**, producing **`e7836aca58bed885adfa80ce5a32629cbd0de379`**. Both integration workflows passed: [46188147750](https://github.com/twinsakinbo-bot/AeroLearn/actions/runs/46188147750) and [46188151406](https://github.com/twinsakinbo-bot/AeroLearn/actions/runs/46188151406). `feat/p1-school-partnership` starts there. Main remains `94a9c104e70310c10098204ebd6c2f2e4b70eee6`.

Source: [original institutional engineering handoff](https://docs.google.com/document/d/1Kn-Lj3Q-va5CEbMfmH-CGyidzA63HFVZQfWZmUqTreI/edit), P1 brief and demonstration/privacy gates, read again before implementation. `/schools`, `/for-schools`, alternate/locale school routes and relevant redirects were inventoried: none existed on the accepted baseline. Existing `app/contact`, `/api/contact` and marketing chrome were reviewed. The general contact endpoint sends mail, so this page has its own non-delivering queue. No existing retail page, contact route, authentication flow, question set or financial operation is replaced.

This is the final development phase of the original institutional roadmap, not a launch. No production access/change, deployment, main merge, paid service, school outreach, AI inference or Mathematics publication is part of this work. Vercel Git deployment is explicitly disabled for the feature branch. The new page is default-off, noindex and absent from the public sitemap/navigation.

## Implemented experience and claim boundaries

`/schools` uses AeroLearn's existing Logo, ThemeToggle, Inter/Nunito, navy/orange palette, container, field and button tokens. It has a fixed navy hero, a labelled illustrative revision cycle without invented results, audience-specific benefits, capability details, proposed staff walkthrough, optional approval-gated pilot, native keyboard-accessible FAQ and staff form. There are no testimonials, partner marks, customer totals, prices, guarantees, new analytics, animated entrances or third-party media. The mobile button can wrap; reduced-motion preference is respected. The skip link targets the page's main landmark.

Claims trace to accepted implementation:

| Page content | Accepted source / boundary |
|---|---|
| School seat pools, codes, expiry, manual activation/renewal | `institutional_licensing.sql`, P0-B ledger and interface. No automatic charges or approved school price. |
| Assigned formative activities | P0-C snapshots/submissions and learner interface. Teacher agrees the topic; **operator assigns approved fixed material**. Teachers' reporting access remains read-only. |
| Worked review and saved history | P0-C learner review and bank-backed formative mock workflow. Material/subject availability is checked first. No universal bank-coverage claim. |
| Teacher completion and progress | P0-C verified submissions, assigned cohorts, alias projections, explicit denominators and subject metrics only with data. No client XP/history certification. |
| Staff walkthrough / optional pilot | A proposal subject to school/owner agreement, content review and operational/privacy gates. No booking, enrollment or purchase is implied. |
| AI / trusted assessments | Explicitly **unavailable**: school AI, external execution and shared trusted cohort assessments remain disabled. Coarena remains unapproved. |

The eight original Mathematics questions remain unpublished drafts pending qualified teacher approval. No question content appears on this page and none is imported/published by this migration or form.

## Request protocol, privacy and abuse controls

- Public `POST /api/schools/demo-requests`: accepts school (2–160 characters), enumerated adult staff role, institutional email (up to 200), optional preferred date/time in **Africa/Lagos / UTC+1**, an adult/no-student-data declaration, opaque retry UUID and hidden honeypot. No name, phone, free-text message, uploads, roster, student contacts, account creation or marketing opt-in.
- `school-demo-contract.ts` normalizes whitespace/case and validates both browser and server. Additional keys, student roles, markup/control characters, impossible dates, past/new preferred times, >90-day preferences and common personal email providers are rejected. Institutional-looking syntax and an adult declaration are **not proof of employment, mailbox control or age**. Human verification belongs to the later approved workflow. The domain list is an abuse/usability guard, not identity verification.
- Same-origin JSON only, with fetch-site checks where present and no URL parameters. Browser origin is pinned to explicit `NEXT_PUBLIC_SITE_URL` server configuration (no fallback or forwarded-header trust), because Next can normalize its internal listener URL to `localhost`. Missing/malformed origin configuration fails closed. The server streams at most 4 KiB regardless of Content-Length. No values are echoed in public errors. Missing keys/counters, database errors, invalid receipts and unavailable/disabled storage fail closed. Quota/conflict/infrastructure responses are distinct (429/409/503).
- Before storage, the server HMACs a bounded network identifier with a dedicated secret of at least 32 characters and UTC day scope. Only the hash reaches private counters. Raw addresses, arbitrary headers, cookies and credentials are not retained. A stable random key is generated inside the guarded Windows local runtime and kept under ignored `.local-staging`, never in a `NEXT_PUBLIC_` variable.
- The SQL transaction hardcodes **5 accepted requests per network/hour, 3 per canonical mailbox/WAT day, 50 globally/WAT day**, across all schools and server instances. An advisory lock serializes quota decisions; all three counters and the request commit together. Direct client RPCs are denied. A trusted service RPC cannot supply higher limits. Rotating spoofed network headers cannot bypass email/global bounds. Rejected attempts create no extra rows or counters.
- Successful lost-response retries reuse the UUID and identical canonical fields, create one row and consume one set of counters. Editing the form creates a new UUID; reuse for different content is a conflict. Deletion leaves a contact-free UUID tombstone until original expiry, preventing a delayed retry recreating erased details. A fresh request remains subject to quotas. Preferred time is a preference, not a reservation; the server remains authoritative about new-request dates.
- The UI explicitly says **synthetic details only**, **preview saved**, **no email sent**, **no booking**, and owner approval required before real requests. There is no actual inbox, recipient configuration, webhook, Resend import, auto-reply, worker, export, delivery toggle or follow-up button. `SCHOOL_DEMO_MODE=live` is rejected, not implemented.

### Operator authority and retention

`/app/institutional/partnership` and `GET/DELETE /api/institutional/demo-requests` use the signed-in caller's verified Supabase token, not a service-role read. Database functions lock/check the existing **active owner-controlled operator row** and institutional master control live. Legacy site-admin, school admin, teacher, learner and retail access do not grant review. Removal is effective with the same JWT. Contacts never enter teacher reports or a school-scoped RPC. No client DML, private-schema usage or permissive RLS policy is granted, including to the service role; its only new grants are the narrow submit/purge functions.

Review is 25 rows/page, at most offset 1525. At 50 accepted/WAT day, a rolling 30-day retention window can touch 31 civil days: at most 1,550 unexpired requests. The cap accounts for that boundary. Queries/projections return only requested adult fields, opaque receipt, mode and timestamps; never network hashes, counters or student data. Responses are private/no-store. Operator state clears on identity changes, refreshes, errors and restricted responses; requests are abortable. Ordinary browser storage never receives form/contact data. No mailto/contact-export action is supplied.

Requests expire from review at **30 days**. Accepted submission/review and the service-only purge operation physically remove expired requests, expired counters/tombstones and deletion audit older than **90 days**. Deletion audits contain actor UUID, request UUID, action and time only. There is **no new scheduler**. An operator must run the documented purge daily while a preview retains data and before shutdown/archive; without activity/maintenance, physical deletion can lag expiry. This is disclosed in the notice and is an operational release gate. Daily purge, actual inbox access, lawful contact handling, backup lifecycle/erasure and incident responsibility must be approved before real submissions. No legal compliance certification is claimed. Local Docker backups/volumes are separate copies: do not share them or screenshots containing actual contact details. Existing institutional/financial retention is unchanged.

Network provenance depends on the hosting proxy overwriting untrusted forwarded headers. It is not strong identity or distributed-flood protection. The global/mailbox cap and fail-closed storage apply independently. Owner review of proxy behavior, operational capacity and any future edge protection is required before public collection. No new service is purchased here.

## Migration and switches

Append-only migration **`20261128204941_school_partnership_preview.sql`** is migration **14**, after `20261128200039_provider_integrity.sql`. It creates the private `school_partnership` schema, off-by-default control, requests/counters/deleted IDs/minimal deletion audit, indexes and narrow functions. No backfill, existing migration edit, grant to a new operator, retail mutation, financial ledger edit or question publication occurs. The migration is transactional and tested on fresh disposable PostgreSQL and local Supabase only.

Application gates require both `SCHOOL_PARTNERSHIP_PREVIEW_ENABLED=true` and `SCHOOL_DEMO_MODE=dry-run`; `VERCEL_ENV=production` always rejects. Private page/API also require `INSTITUTIONAL_MVP_ENABLED=true`. The DB submission/review switch is independently off by default. Closed application gates precede backend access. Do not set these flags on production or attach production credentials.

## Local acceptance, including Windows

Use a **fresh dedicated checkout of this branch** without `.env` files or a hosted Supabase link. Docker Desktop, Node 22+ and Supabase CLI 3.x (tested 3.4.0) are prerequisites. See [existing Windows isolation/setup instructions](windows-local-staging.md). The guarded setup still validates project `aerolearn-windows-staging`, API `127.0.0.1:55421`, DB `55422` and app `4323`, strips inherited provider/mail/production credentials and refuses other endpoints.

```powershell
git switch feat/p1-school-partnership
.\scripts\Local-Staging.ps1 -Action Setup
# Setup exits. For this P1 preview use this command instead of ordinary Start:
node scripts/local-staging/runtime.mjs schools
```

Open `http://127.0.0.1:4323/schools`. Test example: `Synthetic Demo School`, role `Teacher`, `staff@school.example.invalid`. No student or real school data. For private review sign in through `/auth/login` using the **synthetic operator** in `.local-staging/accounts.json`, then open `/app/institutional/partnership`. Other seeded roles must receive restricted access. Do not copy test credentials into documentation or communications.

Ordinary `-Action Start` keeps this page off. The explicit `schools` runtime action, after all existing endpoint/link/branch checks, enables only the local DB preview switch and launches with the dedicated local hash secret. It does not activate school/external AI, delivery, content publication or any school term.

In a second terminal run maintenance while the local stack is still running:

```powershell
node scripts/local-staging/runtime.mjs school-purge
# Ctrl+C in the preview terminal stops Next. Preserve the synthetic Docker data:
.\scripts\Local-Staging.ps1 -Action Stop
```

Do not rerun Setup during revocation testing; it reprovisions synthetic memberships. Resume the isolated stack with existing Start, stop its ordinary app with Ctrl+C, then run the `schools` command. Running `schools` again does not reset requests, counters or approvals. PowerShell parsing, the endpoint/environment guards and the real security-test stack have been exercised on Linux. The Windows runtime commands and actual Lenovo execution remain an independent acceptance gate; a Linux browser is not evidence of Windows acceptance. The PowerShell script is parsed by PowerShell in CI.

### Reproduce automated checks

```text
npm test
node tests/ai-provider-direct.mjs
node --import tsx tests/qa/provider-regressions.mjs
node --import tsx tests/qa/provider-errors.mjs
npm run test:math-review
npm run lint
npm run typecheck
npm run build
npm run test:http
npm run test:institutional:http
node tests/mock-start-preflight-http.mjs
node tests/teaching-gates-http.mjs
node tests/ai-cost-gates-http.mjs
node tests/school-demo-gates-http.mjs
npm run test:db:local
npm run desktop:check
npm run test:pilot:e2e
```

The real integration suite requires the isolated **security test stack**, API `59321`/DB `59322`. It creates synthetic Auth users, schools and original software-fixture questions only. Use a fresh disposable database; it intentionally refuses other URLs. It must not run concurrently with production-build or pilot browser scripts sharing `.next`.

```text
supabase start -x realtime,imgproxy,postgres-meta,studio,edge-runtime,logflare,vector,supavisor
# Fresh disposable synthetic stack only; reset deletes its local data:
supabase db reset --local --yes
npm run test:integration:real
supabase db advisors --help
supabase db advisors
supabase migration list
```

Do not use `--remote`, `link`, `db push`, deployment commands or hosted credentials. CI starts a fresh local stack and runs the entire accepted suite plus this preview. [Acceptance criteria](p1-school-acceptance.md) and [exact evidence](evidence/schools/checks.md) distinguish automated engineering tests from independent acceptance. Existing 100+7 independent criteria must be repeated on the final exact head; passing new tests is not a substitute.

## Rollback

1. Stop the local preview; set `SCHOOL_PARTNERSHIP_PREVIEW_ENABLED=false` or return to ordinary guarded Start. Leave `SCHOOL_DEMO_MODE=dry-run`. Never connect mail/provider credentials to work around an unavailable queue.
2. On the **validated isolated local project only**, set `school_partnership.controls.enabled=false`. The append-only DB migration can remain. Public submit and operator review then fail closed. Retain existing financial, institutional, submission and provider audit records unchanged.
3. Continue the local daily `school-purge` operation even with preview disabled; it works independently of the collection switch. Explicitly delete test contacts as needed. Retain contact-free audit/tombstones only for their stated windows and handle local backups separately.
4. If reverting application code to accepted integration `e7836ac`, leave the new private schema inaccessible and arrange maintenance with the retained guarded script or service-only purge RPC. Do not drop shared schemas, reset counters to bypass caps, remove old price holds or destructively reset any non-disposable data.

## Remaining approval gates

Independent OpenBot review and Dan's original 100 + 7 supplemental plus new P1 acceptance; actual Windows/Lenovo execution; owner-approved business inbox, recipient/sender/follow-up copy/channel and contact basis; operational/privacy/retention/backup approval; exact content/teacher review before school use; deployment/public collection approval. Hosted staging remains blocked by the free-project limit: no project upgrade, pause or deletion. This PR does not request production deployment or merge approval. School AI, external execution and shared trusted assessments remain disabled.
