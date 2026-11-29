# P2-A: student-first retail preview

## Accepted baseline and authorization

PR #8 head `91c988eb357aa3a96515ffbba10c4da9927c04c1` was verified against unchanged integration base `e7836aca58bed885adfa80ce5a32629cbd0de379`, then merged **only** into integration as `be8935542c6acf453ed7043f3f290568814a461e`. Integration [run 46202260685](https://github.com/twinsakinbo-bot/AeroLearn/actions/runs/46202260685) passed all five jobs before this branch was created. Its first Supabase startup encountered an occupied synthetic mail port; retrying the unchanged job passed. Main stayed `94a9c104e70310c10098204ebd6c2f2e4b70eee6`.

Branch: `feat/p2-a-retail-entitlements`. The user's P2-A development authorization supersedes the worksheet's older proposal-only wording. Reference: [Student Early Access, gid 22300618](https://docs.google.com/spreadsheets/d/1ZOytd5cUs5Ubjv4G5wNa-pksJIUDmm88Nv7nuBLnxFE/edit#gid=22300618), read on 29 November 2026 WAT. Campaign economics, enrollment, promotions and P2-B checkout are outside this change.

## Architecture audit and compatibility

The accepted application has a Next 15 App Router, a client account shell, a Firestore-shaped PostgREST adapter, private SQL mock snapshots and server-scored immutable results. Ordinary legacy practice uses the metered AI quiz route plus client display counters; those counters cannot enforce bank delivery. Basic full mocks previously used a rolling seven days. All eight legacy retail IDs (plus `pro`) already unlock the same paid profile check. Their existing monetary values match the approved new four paid durations exactly; **no price or duration discrepancy** was found. Names change only in the gated catalog.

The new authoritative catalog is `retail_private.catalog`. Basic is Free forever; Weekly ₦800/7 days; Monthly ₦2,500/30 days; Term ₦4,000/90 days, recommended; Annual ₦15,000/365 days. All four paid durations have the same core limits enforced by database constraints. `lib/plans.ts` remains the legacy grant/code/pending-payment compatibility registry, with unchanged IDs, prices and activation durations. Its legacy checkout, practice and public pricing components are retained without behavioral changes and selected when the preview is off.

Lifetime and exam-season IDs are absent from the new sellable preview catalog, but all purchased grants, pending orders, valid legacy licence codes and permanent access remain recognized. A current legacy paid grant takes precedence over synthetic core grants, retains its prior uncapped practice/mock rights and existing lesson access, and is never shortened. Finite paid expiry still applies; malformed dates never invent access. No payment table, bank account, manual approval operation, institutional licence or AI permission is changed.

## Preview isolation

Three independent gates are required:

1. Server `RETAIL_ENTITLEMENTS_PREVIEW_ENABLED=true`, `RETAIL_PREVIEW_MODE=synthetic`, exact loopback Supabase URL `http://127.0.0.1:59321`, and **no** Vercel hosting marker or URL. This deliberately allows an optimized local build, but no hosted release.
2. Private database `retail_private.controls.enabled=true` (migration defaults false).
3. An explicitly enabled synthetic account in `retail_private.accounts` (migration inserts none).

No browser flag, query string, client price, profile XP/usage field or JWT user metadata controls these gates. New public RPCs taking a user ID are service-only; the HTTP bridge verifies real Auth and supplies that ID. RLS helper functions can expose only the current caller's boolean access decisions. Private schema/table grants remain closed; all new tables have RLS. New grants are synthetic-only and have no public activation endpoint. Deployment is disabled for this feature branch.

An active institutional learner cannot use school membership as a retail Pro grant or enter this preview; their existing school route retains live school/term checks. The institutional bridge delegates directly to the retained accepted mock implementation and stamps the school context on new attempts, keeping them out of retail saved history. Shared/trusted assessments remain disabled and their snapshots are excluded from every new retail history/read operation.

The per-account rollout is a **development isolation control**, not a production rollout mechanism. Do not open public signups or treat unenrolled legacy-account behavior as the new retail entitlement system. Release requires separately approved migration/rollout and secure checkout.

## Atomic delivery, time and answer release

`start_retail_attempt` holds shared control/enrollment locks and the canonical profile row lock before reading current rights, selecting questions, checking counters and creating a snapshot. Quota mutation and snapshot creation commit or roll back together. Grant writers acquire the same profile lock. Concurrent last-slot requests cannot overspend; revocation waits for an already authorized transaction and blocks subsequent starts.

Basic receives 20 newly delivered **revision bank items** per WAT day and one successfully started full mock per WAT calendar week, Monday 00:00 through Sunday. The legacy Basic last-start timestamp carries into its current calendar week rather than granting an immediate extra mock. Core Pro uses the proposed 200 newly delivered items and three full starts per WAT day. Full mocks are a separate allowance, not a debit of the ordinary bank-item pool. Both daily and weekly mock counts advance across tier changes; expiry or renewal does not reset counters. WAT boundaries are explicit `Africa/Lagos`, independent of host/browser/session timezones, sampled after the start lock.

Fresh items are selected before previously delivered items; a partially remaining daily allowance yields only that many fresh items. When only saved items remain, practice is free. Request UUID retries return the same snapshot before any current bank or quota check. Own eligible formative attempts can resume after expiry without a second debit. Server deadline/checkpoint and network-recovery semantics are unchanged. New raw bank/table/view/generic-document reads are restricted for metered accounts, closing alternate uncounted delivery. Existing paid raw revision access is preserved. Anonymous bank/full-lesson reads close while database preview is active to prevent logging out as a bypass.

Only explicitly approved, usable revision-bank rows enter new snapshots; draft, needs-review, malformed or oversized content is excluded. The broker constructs an allowlisted snapshot and public delivery strips keys/explanations. Worked answers are released only through the accepted server submission operation and own saved formative results. No trusted keys, unreviewed AI answers or draft Mathematics are used. The eight Mathematics questions remain unchanged and unpublished.

Saved delivery identifiers and verified lesson completions are preserved separately from client legacy history. Lesson publications/samples require explicit private curation of existing content; the migration approves **nothing**. Basic sees approved samples across subjects where available; Pro sees the approved published library; verified previously completed lessons remain readable after expiry. A server reward trigger rejects attempts to claim a locked full lesson to manufacture historical access. Original selections, scores, achievements, inventory and balances are preserved. Current history/subject summaries use only the latest 50 immutable, server-recorded formative attempts, exclude unfinished/forged/duplicate records, and disclose their denominator; the existing full progress/history route remains linked.

## Interface and scope

`/pricing` and `/app/upgrade` use the same server-loaded catalog and scrollable card component. The detailed comparison matrix appears only on the main website `/pricing`, never inside `/app/upgrade`, as subsequently directed by the owner. The design keeps existing typography, blue/orange tokens and light/dark theme. Card and matrix regions are keyboard-focusable; the table header sticks inside its scroll area; small screens scroll the comparison without widening the document. No new animation, image/video dependency or AI marketing claim is introduced.

The upgrade page shows the actual applicable entitlement, expiry/remaining duration and server usage/reset times, plus a compact native disclosure using the unchanged secure redemption endpoint. Paid card selection is a preview action only: no purchase, bank transfer, receipt upload, pending-payment activation or celebration is implemented. Existing legitimate pending orders remain actionable in the unchanged authorized approval workflow. `/app/pathways` provides JAMB/WAEC/NECO revision sequences with real approved availability and clear gaps; these are not new paid exam packages, predictions or official papers.

The account layout passes the server preview decision to the retained client shell; a read-only summary keeps its plan label consistent with the core learning grant. That display never grants provider, school or learning access. New private reads clear data on account changes and reject obsolete in-flight responses; same-identity token refresh does not reset an active practice UI. Three deterministic fixtures verify out-of-order completion, token refresh and sign-out/unmount. Explicitly unenrolled accounts retain their original practice screen. Original subject-selection preferences and AI display counters remain legacy UI data, and do not authorize the new cross-subject sample library or bank access. A compact marketing-header option is used only by the pricing preview to keep its authentication links inside the mobile menu at 360px; the default header on existing pages is unchanged.

## Migration and local verification

R38 direct examination privacy: `MockLearning` now owns a separate, keyed
examination session for each continuous authenticated identity. The auth
notification invalidates the old session and synchronously removes its private
DOM before another learner's reads can finish. Unmount clears questions, answers,
scores, attempt/retry IDs, deadlines, timers, dialogs, calculator state, review
content and school access. Old resume/school URL parameters are removed on an
identity transition. A same-account token refresh retains the session and active
examination while refreshing its read-only profile.

Every examination request checks its originating session before/after token
acquisition and after response parsing; stale success, error and finalization
callbacks cannot mutate the new session. Availability, school/profile reads and
saved-attempt resumes use the same boundary. Session cancellation also covers
unmount and A→B→A transitions, including when transport ignores cancellation.
No saved attempt, score, receipt, entitlement or usage row is deleted or reset.

`tests/e2e/mock-identity-privacy.mjs` exercises the actual direct page in Chromium
at 360px and 1280px, with deterministic private-response gates and a controlled
browser clock. Its synthetic fetch fixtures intentionally ignore AbortSignal.
It runs additively in both the retained pilot workflow and optimized real-Auth
retail suite; the latter also compares legitimate server-saved history before
and after. The pilot runs 34 cases and the optimized retail suite runs 38,
including saved-attempt/result races, across both viewport widths. A separate
checkout of `ec1207fe` fails the new synchronous private-DOM clearing assertion.
Evidence is emitted as `mock-identity-privacy.json` in each suite's
existing CI artifact. Original tests and acceptance criteria remain unchanged;
independent acceptance of the revised exact head remains separate from CI.

Trust Pass lifecycle follow-up:
`20261129024535_block_preview_trust_pass_grants.sql` makes legacy issuance an
atomic service-only `request_trust_pass` operation. Receipt validation, current
enrollment, existing access and the profile write use the same transaction.
Enrollment inserts/updates and issuance serialize on the canonical profile row;
approval retains its receipt-then-profile lock order. An enabled enrollment
denies a new unverified pass even if server display flags/private controls are
off. A pass committed before enrollment remains an unchanged historical record;
it does not confer purchased access in the preview. Disabled/nonexistent
enrollment preserves the original 24-hour, receipt-owned, one-use behavior.

Server feature checks share `isServerProUser`: enrolled marked passes do not
bypass legacy generation quotas or Pro-only APIs, and synthetic core grants do
not enable new AI rights. The legacy mock bridge rechecks enrollment and paid
rights under its profile lock, including when display controls are disabled.
Administrative history/reconciliation remains able to inspect and manage the
original records. A marked pass with missing expiry cannot block valid licence
redemption as though it were a permanent purchase; permanent purchased and
unmarked legacy grants remain protected from replacement.

`tests/trust-pass-grants.sql` adds rollback-isolated database/privilege checks.
`tests/e2e/retail-trust-pass-lifecycle.mjs` runs inside the existing optimized
real-Supabase retail suite. It signs fresh synthetic accounts into real GoTrue,
uses bearer-authenticated application requests and PostgREST RLS, submits and
reads saved learning work, approves synthetic pending receipts through the
authenticated administrator route, and redeems synthetic valid codes. It checks
active/expired/missing-expiry historical passes, purchased expiry and renewals,
identity isolation, disabled
controls, outages, permanent rights and an observed profile-lock enrollment race.
Evidence is emitted to `docs/evidence/retail/trust-pass-lifecycle.json`. Existing
acceptance documents and original assertions remain unchanged; no real receipt,
purchase, provider execution or production environment is used.

Defensive follow-up migration `20261129023228_distinguish_temporary_retail_access.sql`
corrects the legacy purchased-access exemption. A profile with both
`subscription=pro` and a nonempty `trustPassRequestId` is a temporary, unverified
Trust Pass, not an uncapped purchased grant. In the enrolled retail preview it
uses Basic allowances unless an independent valid core grant applies. The
original Trust Pass endpoint and behavior outside preview are unchanged.
Unmarked legacy Pro, permanent/Lifetime access and all valid purchased plan IDs
retain their original rights. A historical request marker on a purchased plan
(for example after code redemption) does not remove those rights. Pending
receipts still require the existing authorized approval operation.

The replacement function only reads profiles; it does not modify grants,
receipts, history, delivered item IDs, balances or daily/weekly counters. Even
when prior usage exceeds Basic limits, it remains recorded, and eligible saved
attempts and verified completed lessons remain accessible. The SQL runner adds
`tests/retail-entitlement-provenance.sql`: 396 isolated synthetic plan/marker/
expiry combinations plus actual broker/RLS, pending approval and prepaid-code
transitions, history and allowance preservation. All fixture changes roll back.
Existing acceptance criteria and their assertions remain unchanged.

Migration 15: `20261128234108_retail_entitlements_preview.sql`, after all accepted P0/P1 migrations. No existing migration is edited. It adds private catalog/controls/grants/counters/delivery/curation tables, restrictive preview policies and service bridges. It retains the accepted start function as an internal implementation, denies direct service/client legacy bypass for preview retail, and preserves the institutional bridge's live entitlement validation.

Use disposable local Supabase only. Never link a hosted project or load a production `.env`. Existing Docker/Node/Supabase prerequisites apply. `supabase --help` / `supabase db reset --help` must be consulted for the installed version: CLI 3.4 defaults reset to local; **never supply `--remote`**. A local reset deletes local fixture data and is not a routine startup command.

```text
npm ci
npx playwright install --with-deps chromium
bash tests/run-database-tests.sh
npm test
npx --yes supabase@3.4.0 start -x realtime,imgproxy,postgres-meta,studio,edge-runtime,logflare,vector,supavisor
# Fresh disposable local stack with all migrations; no production link.
npm run test:integration:real
node tests/e2e/retail-entitlements.mjs
```

The retail script refuses non-loopback API/database URLs and hosted project links, creates only `example.invalid` synthetic identities, configures its own explicit server environment, builds an optimized application and captures 360px/1280px light/dark screenshots. It supplies no provider/mail key and blocks unexpected browser origins. It disables the private retail control on exit. For repeat baseline verification, reset/recreate only the disposable local database first; accepted fixture scripts intentionally reject duplicate institutional records.

Build isolation matters: the retail browser build intentionally embeds local public Auth configuration. Rebuild with the ordinary unset public environment before running the original loopback-spy HTTP suites; Next inlines public variables into server/client output. CI's web and real-Supabase jobs are separate, and the latter builds the retail preview only after the accepted integration tests. Do not edit application/environment files while a development-mode acceptance server is running. A clean frozen-source full run passed after isolating development reloads; no original acceptance assertion was relaxed. The generic HTTP scanner keeps all 106 original 401/403 checks and adds four explicit 404 checks for the new, default-off P2 route; enabled P2 real Auth is covered separately.

For a manual preview, use the same local-only environment, run the synthetic fixture script, then explicitly re-enable the private control for those synthetic accounts and start Next with the synthetic preview environment. Keep service credentials in server environment variables only. No reusable real/student credentials are committed; use Supabase's local Auth password reset/admin API to set a disposable password for the `p2-a-* @example.invalid` fixture accounts. Do not reuse passwords elsewhere. Shut down the local Next process and run `supabase stop` from this isolated checkout when finished; never stop hosted projects.

## Capacity evidence and release limitations

The synthetic run measures 200 actual newly delivered text bank items and three maximum four-subject full mock starts (480 mock items) for one core Pro day, API latency and response bytes; deterministic competing requests cover final capacity. `synthetic-capacity.json` contains a clearly artificial egress-rate sensitivity, **not** a real vendor quote, serving-cost estimate or profitability finding. It excludes storage/CPU/support/overhead, real content distribution and further review/lesson/media traffic. No inference is used.

The ceilings are implemented and testable but remain **proposed for release**. Actual infrastructure capacity, real serving costs, approved sample/content coverage and owner budget review remain blockers to public release. Private publication/sample registries start empty. P2-B must implement authenticated server-priced orders, private receipts, operator approval and idempotent commercial activation before any purchase CTA becomes live. P2-C must separately implement any promotional grants/campaigns. No purchase pressure, campaign, automatic charge or new AI capability is authorized here.

## Safe rollback

1. Turn the local server preview flag off and set `retail_private.controls.enabled=false` in the **disposable local** database. Existing retail UI/rules resume; no new P2 API work is accepted. Do not run this against production.
2. Keep counters, delivery IDs, core grants, completed-lesson grants, attempt snapshots, verified results and financial reconciliation records intact. Do not reset quotas or delete history to roll back UI. The retained server wrappers delegate to accepted legacy behavior while preview is disabled.
3. Revert application presentation if necessary while retaining the additive migration and disabled controls. Dropping the migration is not a safe routine rollback: it would discard history/access and remove guards. A future schema removal needs an audited preservation/migration plan and separate approval.

No production access/change, deployment, main merge, real payment, live provider request, outreach or spending. Request independent review and acceptance of the exact draft PR head before release or follow-on commercial work.
