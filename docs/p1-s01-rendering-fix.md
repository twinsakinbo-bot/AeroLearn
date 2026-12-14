# P1 S01 / S32 acceptance blocker

## Classification and pinned reproduction

**Application rendering / layout-boundary defect, plus a gap in the original engineering HTTP-only coverage. Not an authorization bypass and not a defect in Dan's independent assertions.** No Next.js/dependency upgrade or acceptance-criteria change is required.

Candidate reproduced: `52e4dcc5f301f002ef3ca50424f59d9020ee5d58`. Dan's [failed run 46193341994/job 141128900787](https://github.com/twinsakinbo-bot/AeroLearn/actions/runs/46193341994/job/141128900787) uses QA commit `a6c36081977aea93eec0d742969730f843d05195`. The original QA script and workflow are archived byte-for-byte in `tests/fixtures/independent-p1`; `tests/qa/p1-closed-gate.mjs` has the exact original script SHA-256 `9a557aa3109a23108450a26ce5b600a77eef8dc0141bfa1b7358dda17a002968`. CI checks byte identity and executes it unchanged.

The unmodified script reproduced the same first-case result locally: public `/schools` HTTP 404 with a visible 404 heading; private `/app/institutional/partnership` HTTP 200, internal `NEXT_HTTP_ERROR_FALLBACK;404` marker, zero visible headings, no unavailable message. It failed at the exact `QA: no rendered unavailable state or framework closure evidence` assertion. See [before exact-script log](evidence/schools/gates/independent-before.txt).

The same browser matrix was also run against an optimized production build of the untouched pinned source, not only development: it recorded 48 states with 32 failing checks, including all private-page rendering probes. The fixed production build records 48 states with zero failures, all 12 API probes 404 and zero backend calls. See [comparison manifest](evidence/schools/gates/comparison.json), [production negative-control observations](evidence/schools/gates/before-production/observed.json), [fixed production observations](evidence/schools/gates/after/observed.json), [unchanged independent script after fix](evidence/schools/gates/independent-after.txt) and [full local verification summary](evidence/schools/gates/verification.txt). No application/configuration/package/migration source in the negative-control checkout differs from the pinned candidate; generated PWA build output is not a source change.

The private page originally inherited `app/app/layout.tsx`, a client account shell. That shell returns a loading spinner (screen-reader text “Loading your dashboard”) before mounting children, then may redirect to sign-in/onboarding or load a profile. Consequently the server page's `notFound()` was present in streamed framework metadata while the unavailable child UI was concealed. The error marker was real, but it was not visible closure. The feature/API flags themselves correctly evaluated closed. Checking response text for a marker did not test browser rendering.

The expanded negative control also records the server fallback's dependence on JavaScript/first-paint processing, independently of account authentication: with JavaScript disabled the old global public fallback could be blank in development. These extra probes are diagnostic/regression protection, not changes to S01. We do not replace an unavailable message with an authentication redirect or merely wait for a loading screen to disappear.

## Focused application fix

- Move only the private P1 route into `app/(partnership-preview)/app/institutional/partnership/`. **Its URL is unchanged.** The route group no longer inherits the client account layout.
- Server layouts for that group and `/schools` evaluate the same existing feature controls before rendering children. A closed route directly returns a small, static `PartnershipUnavailable` view: visible heading, main landmark/skip target, readable explanatory text and a plain return link. It has no authentication/data dependencies, form, queue controls or link prefetch.
- Enabled private rendering explicitly uses the **unchanged** existing account shell around the **byte-identical** request queue. Its authenticated backend and live operator checks are unchanged. Enabled public content/form is unchanged. The existing page guards remain as backstops.
- The unavailable view is an intentional informational **HTTP 200** page. It does not claim to be a protocol 404. All three disabled API operations continue to return **HTTP 404** before authentication, validation or any backend call. Dan's original S01 assertions expressly allow a page with a visible unavailable state; they are unchanged. No private capability is enabled by the informational page status.
- Strengthen the engineering HTTP check to require the actual unavailable `<h1>` in server HTML instead of accepting only an internal 404 marker. Add browser checks; do not remove the existing API status/no-backend assertions.

No API, authorization, RLS, private schema, quota, retention, tenant, profile-version, licensing, price, payment or provider implementation changes. No migration or dependency change. Public/retail account layouts outside these two P1 paths are untouched.

## Expected versus observed evidence

The original four configurations are preserved exactly (unset is actually unset, rather than inherited or set to a false-like string):

| Configuration | Preview flag | Mode | Hosting marker |
|---|---|---|---|
| Preview absent | unset | unset | unset |
| Mode absent | true | unset | unset |
| Forbidden live request | true | live | unset |
| Production marker, local process only | true | dry-run | production |

In all cases the institutional master flag is true to prove the P1 controls themselves close the feature. No production environment is accessed or deployed.

| Probe | Expected | Before pinned candidate | Fixed candidate |
|---|---|---|---|
| Original independent browser script | Visible unavailable state, no P1 UI, no configured backend calls across all four cases | Exact same assertion failure as Dan | See exact-script log and current PR CI |
| Public first render | Clear unavailable message | Default visible 404 with JS; blank global fallback in JS-off development probe | Static server heading/message, no auth dependency |
| Private first render | Clear unavailable message on requested URL | Internal marker plus “Loading your dashboard”; no visible heading | Static server heading/message on the same URL |
| Closure after hydration/reload | Stable, no redirect or private UI | Hidden child can depend on account/hydration state | Tested by real browser, no login/onboarding redirect |
| Disabled POST/GET/DELETE | 404, cannot create/read/delete | 404 | 404, including a well-formed synthetic submit/delete probe |
| P1 browser/backend traffic | Zero | Original flags already closed APIs; the rendering failure prevented independent completion | Explicit browser interception plus configured loopback server spy |
| Enabled dry-run | Existing form/operator/authorization behavior | Previously independently accepted 137 criteria | Full existing real local Supabase/integration suite rerun; no policy change |

`tests/e2e/p1-disabled-pages.mjs` records all **48** combinations: four configurations × public/private × 360px/1280px × anonymous JS-on / JavaScript-off / synthetic cached-session stress. The cached session is deliberately **not a valid Auth credential**; it tests accidental mounting of account machinery. Real valid JWT behavior is covered separately by the existing enabled Supabase suite. Requests to unexpected browser origins are blocked and fail the test. The configured backend is a disposable loopback spy, not Supabase or an external service. No provider/mail key is supplied.

The additional production harness initially used Playwright's `serviceWorkers: block`. That artificial registration result triggered Workbox's `Cannot read properties of undefined (reading 'waiting')`, even while all 48 views rendered correctly. This was a separate expanded-harness compatibility issue, not Dan's S01 failure. Fresh isolated contexts now exercise the native production PWA; request events are observed in addition to routing interception, and zero page exceptions/traffic are still required. No exception filter, PWA application change or weakened assertion was introduced. Dan's original development-mode script still uses its original service-worker setting unchanged.

Screenshots: [before private mobile](evidence/schools/gates/before/preview-absent-private-360.png), [after private mobile](evidence/schools/gates/after/preview-absent-private-360.png), [after private desktop](evidence/schools/gates/after/preview-absent-private-1280.png), [after public mobile](evidence/schools/gates/after/preview-absent-public-360.png), [after public desktop](evidence/schools/gates/after/preview-absent-public-1280.png). Each before/after directory includes all four configurations and both widths, plus `observed.json` with actual DOM/status observations and failure/request counts. Public screenshots hide only Next developer chrome; page exceptions are still asserted. No student/contact data or real session tokens are captured.

## Reproduction and CI

Use an isolated checkout without `.env` files or a hosted Supabase link. Install the committed dependencies and Chromium. All probes use loopback only. Run these sequentially because development and production mode share `.next`:

```text
npm ci
npx playwright install --with-deps chromium
npm run build
node tests/school-demo-gates-http.mjs
node tests/e2e/p1-disabled-pages.mjs
cmp tests/fixtures/independent-p1/p1-closed-gate.original.mjs.txt tests/qa/p1-closed-gate.mjs
node tests/qa/p1-closed-gate.mjs
```

The independent script deliberately starts **Next dev** with its original flags, browser behavior and assertions. It is last in the web CI job. The new matrix tests the actual optimized **production build**, adds first-paint/reload/no-JS probes and captures evidence. A supplemental development run records the same matrix. `P1_GATE_EVIDENCE_STAGE=before` changes output location only; failures still exit nonzero. A detached checkout of the pinned candidate plus the exact same matrix runner is the negative control; application sources in that checkout must have no diff from `52e4dcc`.

The entire original five-job CI suite is retained, including 106 unit tests, all provider assertions, 14 migrations/16 SQL suites, all deterministic concurrency tests, real local Auth/PostgREST/RLS, enabled form/operator flows, original retail/mock/reporting regressions and 360px/1280px pilot workflow. New browser evidence uploads as `p1-closed-gate-browser-evidence`. The PR records the final exact SHA and all complete workflow results; passing engineering CI is not Dan's independent acceptance.

## Dan's final independent verification

1. Pin the exact revised head shown in PR #8, verify it is still draft, targets only integration, and inspect the narrow diff from `52e4dcc`.
2. Base the independent QA branch on the revised application head and reuse `tests/qa/p1-closed-gate.mjs` byte-for-byte. Reapply the independent QA-only workflow with **only its pinned application SHA updated**; retain the QA-only diff check, network isolation and all original assertions. Do not point the old QA branch at a new SHA without first basing it on that application commit. No correction of Dan's harness or criterion relaxation is needed.
3. Verify all four configuration logs complete, both requested URLs show the unavailable view at 360px/1280px, no form/private queue appears, and configured backend/browser P1 traffic is zero. Disabled submit must fail even for well-formed input. Do not count a streamed marker, login page, spinner or blocked request as a pass.
4. Review the production-build matrix/screenshots and repeat enabled dry-run, real operator authorization/revocation, retention/rate/tenant checks and all **137 previously passed** criteria (the accepted 107 baseline plus 30 P1), then resolve S01/S32 on this exact head. Actual Windows and other operational gates remain separate.
5. Record the independent verdict before approval. Staff rehearsal remains on hold until that verdict and the relevant owner/operational approvals. Do not merge, deploy or contact a school.

## Rollback and scope boundaries

There are no migrations or data changes to roll back. Keep P1 collection disabled; retain existing private requests/audit and maintenance policy. Reverting to the old route layout reintroduces this visibility defect, so disable the preview while investigating rather than claiming its spinner/404 marker is closure. Do not revert security policies, reset quotas or discard records to address a presentation problem.

School AI, external provider execution and shared trusted assessments stay disabled; Mathematics content remains unpublished. No production access, deployment, main merge, spending, real payment/provider call or outreach. Retail pricing, entitlements and promotional campaigns are out of scope and unchanged.
