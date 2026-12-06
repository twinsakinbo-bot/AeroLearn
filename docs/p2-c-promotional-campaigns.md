# P2-C promotional campaign manager — synthetic preview

Base: `b5f1cf8f88acd2ed27e613b6a301d338a5ae2309`. Feature branch: `feat/p2-c-promotional-campaigns`. Integration target only: `integration/p0-a-waec-staging`. Draft delivery; independent acceptance and owner integration approval pending.

## Scope and preserved decisions

This implements a reusable administrative campaign manager and a **default-off, local synthetic-only** Student Early Access preview. It does not authorize a hosted campaign, deployment, real student collection, outreach, provider calls, payments, spending or commercial activation. The Vercel deployment setting for this branch is false before its first push. Main and integration are not changed by this PR.

All prior P0, P1, P2-A and P2-B acceptance files, independent dispositions and archived assertions remain intact. The generic HTTP route-discovery harness adds four disabled-campaign checks alongside the existing retail/checkout gate checks; every existing assertion is unchanged. P2-A gates **R38, L01, L09 and L10 remain OPEN**. P2-B remains **5/15 passed, 10/15 partial** under its owner's integration-only exception; all ten partial criteria remain partial. Its mandatory production-security gates remain OPEN: **receipt quarantine/sanitization/malware screening; hard parser isolation; production-scale shared abuse/resource limits**. B15's owner-provided disposition remains passed on all three routes. P2-C engineering regression results do not independently close any of those gates.

No checkout switch, live bank configuration, receipt policy, purchase ledger, school licence, Trust Pass classification, customer profile or historical learning/usage data is rewritten by the migration. Checkout remains independently default-off.

## Architecture

```mermaid
flowchart LR
  A[Verified campaign administrator] --> B[Next API: bounded request and local-only gate]
  C[Signed-in synthetic learner] --> B
  B --> D[Shared database request limit]
  D --> E[Service-only campaign command]
  E --> F[Campaign row lock: state, dates, batch, cap, budget]
  F --> G[Learner profile lock: current eligibility and entitlements]
  G --> H[Immutable promotional grant + claim audit]
  H --> I[Existing retail entitlement resolver]
  J[Purchased and institutional rights] --> I
  I --> K[Core practice, lessons and account display]
```

The new `campaign_private` schema has RLS on every table and no schema/table/function privileges for `anon` or `authenticated`. Public RPCs are explicitly revoked from both roles and granted only to `service_role`. Next obtains the actor from a verified Supabase Auth bearer token; the JSON body cannot supply it. The existing service-only RPC pattern is retained with empty function search paths and fully qualified relations. No user-editable metadata authorizes administration.

Campaign administrators require both a server-controlled profile role of `admin` and a distinct enabled `campaign_private.administrators` entry. School operators, payment operators and ordinary administrators receive no campaign rights automatically. The UI confirms this permission before displaying administrative controls. There is no permission provisioning or eligibility/consent collection endpoint.

Campaign terms include name, description, dated admission window, duration, participant cap, positive admission batches whose sum equals the cap, per-grant synthetic estimate and budget. Terms are editable only in draft/scheduled state before any invitation exists. State changes are audited. Draft, scheduled, active, paused, closed and completed are supported. **Scheduled never activates automatically**; activation is always a separate explicit command inside the local synthetic gate. Completed requires closed admissions and no outstanding active grants. Advancing a phase opens the next cumulative batch and never changes existing grants.

### Invitations and atomic claims

An invitation is 32 cryptographically random bytes encoded as 43 base64url characters. Only SHA-256 is stored. It is bound to one account and expires after 15 minutes. Invitations are displayed once to the synthetic administrator for manual copying; nothing is delivered. A student can paste a token at `/app/promotions`. A local fragment link `/app/promotions#invite=TOKEN` is also supported: the fragment is removed immediately, never sent as an HTTP path/query/referrer, and never persisted by application code. Avoid putting tokens into query strings, screenshots, documents or logs. Invitation metadata and audit events contain no raw token or contact information.

Claims lock the campaign row, then the learner profile, and sample the clock after acquiring both locks. The database rechecks state, admission dates, invitation expiry/owner, explicit eligibility/consent fixture, current retail enrollment, purchased access, institutional membership, cumulative batch capacity, overall cap and planning budget. Retail enrollment, eligibility changes, purchases/licence writes and school membership changes serialize on the same profile lock. One immutable grant per `(campaign_id,user_id)` plus the campaign lock prevents duplicate grants and final-place over-admission. Retrying a previously successful token returns the original grant, even after admission is paused or the invitation expires; it does not extend access or replay welcome confirmation. An overall disabled database control blocks new claims; the account read and earned entitlement remain available.

Invitation creation is bounded to three per recipient per campaign per hour and four times the participant cap overall. A separate, committed shared database request window limits campaign POSTs to 60 per authenticated account per minute, counting authorized but rejected claims too. This persists across application instances and restarts. No device fingerprint, shared-IP exclusion or third-party service is involved. These preview bounds are **not production-scale abuse validation**, and do not close the P2-B shared-resource gate.

### Entitlements and expiry

Student Early Access defaults to 25 participants, batches **5 / 10 / 10**, and exactly **30 × 24 hours** from the successful claim. Its key enforces a 30-day duration and cap no larger than 25 at both HTTP and database boundaries. Other synthetic campaigns can use other bounded durations and caps.

The immutable promotional ledger is distinct from retail core/purchased grants, institutional licences, profile subscriptions and Trust Pass. No subscription/profile field is promoted or replaced. The previous retail resolver runs first; valid purchased/legacy access wins. Otherwise an unexpired promotional grant supplies **core Pro only**: approved lessons, 200 new bank questions/day and three full mocks/day. It does not alter AI authorization, balances, rewards, counters, saved activities or payment records. Current school access follows the existing institutional path. The account response separately projects the original institutional resolver’s valid formative rights and expiry; it never relabels a school capability as full core Pro.

Expiry is computed on every server entitlement read. Expired promotions fall back to the original resolver's Basic or valid independent entitlement. Purchases, renewals, approved receipts and redeemed codes keep their own durations and provenance. Repeated claims, token refresh, logout, reinstall or a new invitation cannot restart the same campaign grant. The account displays the exact `Africa/Lagos` expiry with an explicit **WAT** suffix and calm remaining duration; no pressure countdown or payment enrollment is added. The confirmation is a static green panel only after `grantedNew:true` from the server. There is no animation to replay and no motion required under reduced-motion settings. Account switching unmounts state, aborts requests and rejects delayed responses using the accepted checkout identity boundary; same-account refresh retains active form state.

### Cost, privacy and rollback

The initial estimate is **₦480 per grant**, purely a hypothetical planning fixture; 25 grants produce a proposed ceiling of **₦12,000**. It is not a measured production cost or authorization to spend. The manager shows committed and maximum estimates, budget, invitations, claims, remaining places, active grants and expirations as aggregates. No directory, student contacts or private learning information is returned to campaign administrators. Claims enforce the configured budget atomically; billed AI is excluded.

Rollback is non-destructive: **pause or close admissions**, or disable `campaign_private.controls` to stop new commands. Disabling the server preview flags hides campaign routes. Leave the immutable grant ledger and entitlement resolver in place so existing earned grants run to their original expiry. Do not drop the schema, truncate grants, rewrite customer profiles or reset usage as rollback steps. Expiration and independent entitlements continue normally. Eligibility and administrator fixtures can be removed only through owner-controlled local test setup; there is no public enrollment path.

## Explicit P2-C acceptance criteria

All statuses below refer only to implementation verification, not Dan/OpenBot independent acceptance. None replaces an earlier criterion.

| ID | Requirement | Regression evidence |
| --- | --- | --- |
| C01 | Default off; hosted environment cannot activate pages or API; deployments disabled before push | unit gate matrix; four HTTP gate checks; authenticated disabled-page browser checks; `vercel.json` |
| C02 | Verified identity; separate campaign permission; school/payment/general user denial; no client actor spoof | database privilege checks; authenticated API/RPC/browser checks |
| C03 | Create/configure bounded reusable draft terms; published terms frozen | unit form validation; SQL/HTTP lifecycle |
| C04 | All six states; explicit activation; scheduled never auto-activates; completed only after expiry | SQL lifecycle; authenticated lifecycle and admin UI |
| C05 | Initial 25 maximum, exactly 720 hours, cumulative batches 5/15/25 | unit defaults; SQL duration; authenticated 25-recipient lifecycle |
| C06 | Opaque 15-minute owner-bound invitation; only digest stored; wrong identity and expiry fail closed | SQL/HTTP invitation checks |
| C07 | Unique immutable per-campaign grant; retries retain exact ID/expiry; no new grant on logout/reload | SQL immutability; authenticated retry and browser refresh |
| C08 | Atomic final batch and overall cap under concurrent claims | nine deterministic PostgreSQL row-lock barriers; authenticated concurrent final-place tests |
| C09 | Exclude active paid/permanent/school, missing consent, unenrolled or non-synthetic recipients; live recheck | SQL/HTTP matrix; concurrent paid/consent/school/enrollment changes |
| C10 | Grant expiry retains independent purchases/renewals/receipt/code rights and falls back correctly | SQL expiry; authenticated overlap and Basic fallback; original checkout suite retained |
| C11 | No learning/reward/usage/payment history reset or promotional profile overwrite | SQL/profile snapshots; authenticated counters/history assertions; all original suites retained |
| C12 | Core learning access only; no new billed AI privileges or live provider calls | separate resolver; unchanged AI checks; original AI suites; browser external-request denylist |
| C13 | Exact WAT expiry, remaining duration, voluntary plan link, no auto-payment, no urgency | authenticated mobile/desktop account and expired view screenshots |
| C14 | Green confirmation only on new server-confirmed grant; no refresh replay; reduced motion | authenticated browser welcome/reload assertions |
| C15 | Immediate identity clearing and suppression of delayed private responses; same-account refresh preserved | deterministic authenticated browser request barrier |
| C16 | Aggregate admin metrics; minimal eligibility/consent fixture; no student directory or raw-token logs | authenticated privacy assertions; private schema and API projections |
| C17 | Planning-only estimate/budget, ceiling ≤ ₦12,000, no actual charge | unit invalid-budget matrix; SQL/HTTP committed estimates and capacity |
| C18 | Shared database throttles survive app restart; failed claims consume limit; bounded HTTP input | authenticated shared-limit check; API bounded body |
| C19 | Pause/close/control rollback blocks new admissions and retains earned grants | SQL lifecycle, concurrency and authenticated rollback |
| C20 | Responsive light/dark UI, labels, keyboard-operable claim form, accessible statuses, no horizontal overflow | authenticated Chromium browser assertions and screenshot matrix |
| C21 | Prior acceptance evidence, four P2-A gates and ten P2-B partials/three production gates preserved | unchanged baseline files; this acceptance record; PR description |
| C22 | No deployment, real activation/enrollment, communications, provider calls or spend | local-only guard, empty default database controls, external network assertions; CI contains verification only |

## Reproduction and evidence

- `npm test`: includes `tests/campaigns.test.ts`; existing tests remain intact.
- `bash tests/run-database-tests.sh`: migrations, all prior SQL/concurrency suites, `campaign-lifecycle.sql` and `campaign-concurrency.mjs` in a disposable PostgreSQL container.
- Existing isolated Supabase CI sequence remains intact, followed by `node tests/e2e/campaigns.mjs`: real local Auth, bearer JWT verification, PostgREST, PostgreSQL and optimized Next/Chromium. The test runner refuses a hosted link and any inherited application env file, pins backend/app to loopback, denies external browser requests, and provisions only reserved-domain synthetic fixtures. Time passage is simulated only in test SQL with the immutable trigger temporarily disabled on synthetic fixture rows; the application's immutable history is separately tested. The harness removes only its own campaign rows in local fixture teardown, leaving earlier suites’ evidence and records intact.
- Local security advisors report the two pre-existing baseline objects (`public.public_profiles` definer view and `public.doc_patch` mutable search path), with no campaign findings. Their definitions are unchanged; this does not replace the prior independent reviews. See `evidence/campaigns/local-advisors.json`.
- Screenshots and structured results: [`evidence/campaigns/`](evidence/campaigns/README.md). CI uploads the same evidence as an artifact. Exact commit and green run links are supplied in the draft PR delivery.

Mandatory independent review: **Dan and OpenBot**, then **explicit owner approval before integration**. This branch does not merge itself or change PR #3's draft/unmerged status.
