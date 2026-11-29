# P1 school partnership engineering evidence

The original HTTP-only gate checks below did not establish visible private-page closure. See the [S01/S32 rendering supplement](../../p1-s01-rendering-fix.md) and `gates/` for the preserved independent failure, narrowly scoped application fix and additional real-browser proof. Independent acceptance is still required on the revised exact head.

Synthetic local verification, 28 November 2026. This is not independent acceptance, a production deployment or evidence of a school booking. The draft PR records its exact head and complete GitHub Actions run URLs; review those checks for that same head.

Baseline: approved PR #7 `2b293a4819c15e940d2b17c8bb627c463149f14c`, merged only into institutional integration as `e7836aca58bed885adfa80ce5a32629cbd0de379`. Both integration runs passed: [46188147750](https://github.com/twinsakinbo-bot/AeroLearn/actions/runs/46188147750), [46188151406](https://github.com/twinsakinbo-bot/AeroLearn/actions/runs/46188151406). Main is unchanged. The 100 original and seven supplemental independent criteria remain the baseline for Dan/OpenBot to repeat.

| Check | Exact command / scope | Observed result |
|---|---|---|
| Unit regression | `npm test` | **106 passed, 0 failed**; all 93 accepted unit tests retained, 13 new P1 tests. |
| Independent provider assertions | `node --import tsx tests/qa/provider-regressions.mjs` | X01, X02, X07, X03, X04, D18 passed unchanged. |
| Nested provider errors | `node --import tsx tests/qa/provider-errors.mjs` | Eleven typed-error/retry cases passed; fake providers only. |
| Direct provider guards | `node tests/ai-provider-direct.mjs` | Unscoped chat/audio execution denied; no external calls. |
| SQL and concurrency | `bash tests/run-database-tests.sh` | **14 migrations, 16 SQL suites**; all existing profile, invitation, payment, licensing, teacher and seven finance barriers passed; **five new P1 lock barriers** passed. |
| Quality/build | `npm run lint`, `npm run typecheck`, `npm run build` | No lint errors/warnings, type check passed, optimized build passed. No dependency changes. |
| Desktop | `npm --prefix desktop-app run build` | Passed. |
| Existing HTTP authorization | `npm run test:http` | 106 missing/invalid-token checks passed. |
| School safeguards | `npm run test:institutional:http` | 16 passed, no real accounts/provider/email. |
| Mock start preflights | `node tests/mock-start-preflight-http.mjs` | 12 passed, including context/flag checks before bank loading. |
| Teacher / finance gates | `node tests/teaching-gates-http.mjs`, `node tests/ai-cost-gates-http.mjs` | Eight teaching and three finance gates passed. |
| P1 closed gates | `node tests/school-demo-gates-http.mjs` | Four actual production-build configurations passed: preview off, absent mode, forbidden live mode, production-host override. Public/private API and page checks, **zero backend calls**. |
| Real backend | `npm run test:integration:real` after fresh local reset | Real local GoTrue sign-in, JWT verification, PostgREST, RLS and full P0-A/B/C/D/retail baseline passed, followed by new schools workflow. API `127.0.0.1:59321`, DB `59322`; other targets refused. |
| Browser pilot | `npm run test:pilot:e2e` | 360px/1280px draft short activity, submission/cancel, failed-save retry, score/review/history; 40-question Economics and timer/concurrent submit baseline. See CI and existing synthetic pilot evidence. |
| Maths draft | `npm run test:math-review` | Eight independent calculations passed. SHA-256 **`00dd51de285a183ff37366c9df81bf3ce931c79b306884ef8cbc2a9c7b350240`** unchanged; approval PENDING, publication DRAFT. |
| Windows guards | Unit guard checks, Node syntax check and PowerShell parser | Production/alternate/URL-override/inherited-secret guards passed; PowerShell parsed. Actual Lenovo/Windows runtime acceptance remains separate. |
| Local migration history | `supabase migration list` | Fourteen ordered migrations, ending `20261128204941`, on loopback test DB only. Fresh `supabase db reset --local --yes` succeeded. No hosted operation. |
| Advisors | `supabase db advisors` on local DB | No new school-partnership object diagnostic. Unchanged baseline security diagnostics: `public_profiles` definer view and `doc_patch` mutable search path; existing performance warnings remain separate. |
| Dependencies | `npm audit --audit-level=critical` | Passed threshold; four existing low advisories remain. No package/lockfile upgrade. |

## P1 expected versus actual

- SQL fixture operator `ca000000-0000-4000-8000-000000000001`, non-operator `…0002`, and retry/delete request `ca100000-0000-4000-8000-000000000001` are invented. The fixture rolls back. RLS/ACL, default-off, RPC validation, canonical email/school, WAT windows (session Honolulu), quotas, idempotency, operator-only bounded pages, same-identity revocation, deletion/tombstones and physical purge all passed.
- Five concurrent tests wait for an observed PostgreSQL lock barrier, then release a transaction. Network final slot: exactly five requests; mailbox final slot across schools/networks: exactly three; global final slot: exactly fifty. Duplicate retry: exactly one request and three counter increments. Revoked operator's blocked review: 42501 with the same identity. No sleeps are used to assume a winner.
- Real local browser submits one synthetic staff request per width, deliberately discards the successful 201, retries the same UUID, receives 201 and observes **one** stored row per address. Preferred `10:30 WAT` persists as `09:30 UTC` on a browser configured for Los Angeles. A saved response is required before the loss is injected; this is an intentional fault test, not a real service outage.
- Three additional synthetic HTTP requests for one institutional-looking address succeed; the fourth returns 429 and Retry-After. Operator sees **five** total rows before explicit deletion. Teacher, learner, retail and both school-admin JWTs cannot review or submit directly through the privileged RPC. Same-JWT operator revocation returns 403; refreshed UI clears contacts. Deletion removes the selected contact and retains only its opaque tombstone/minimal audit.
- Real requests with extra student fields, no adult declaration, honeypot, or foreign origin are rejected; DB disabled returns 503. Public browser sees loading, network-recovery error and accurate dry-run success. Private view exercises empty, populated, injected 503 and real revoked-access states.
- Captured public-browser external requests: **0**. Contact/email/AI/automation routes used by the page: **0**. New API dependency paths contain no mailer/provider/webhook. Test servers have blank mail/provider keys, and their only database credentials point to loopback. There is no delivery worker or live mode to exercise.
- Public form/contact details are absent from localStorage/sessionStorage and URL payloads. Private responses are no-store; page is noindex/no-store and omitted from sitemap. Headers/keys/network identifiers are not present in operator projection. All displayed contact data is synthetic.

## Screenshot inspection and corrected failures

[Desktop page](schools-1280.png), [360px page](schools-360.png), [dark 360px](schools-dark-360.png), [mobile success](form-success-360.png), [mobile loading](form-loading-360.png), [mobile error/retry](form-error-360.png), [desktop operator](operator-1280.png), [mobile operator](operator-360.png), [empty](operator-empty-360.png), [restricted](operator-restricted-360.png). Matching 1280px form-state images are also included. Public screenshots hide only Next development-tools chrome; page exceptions still fail the test. No learner codes, tokens or real contact data are captured.

Visual inspection found and fixed a genuine global-heading contrast conflict on the navy hero and stretched eyebrow styles. Automated checks pin the hero colour in light/dark modes; mobile wrapping, keyboard disclosures, error focus, landmarks/labels and reduced motion are exercised. The test initially read hidden FAQ text without expanding it; it now opens the native disclosure by keyboard and retains the same policy assertion. This was a fixture interaction error, not missing policy content.

A real local origin mismatch was also reproduced outside browser automation: Next normalized the request URL to localhost while the browser used 127.0.0.1. The fix pins Origin to explicit server configuration and ignores forwarded-host values; missing/malformed configuration remains closed. Unit and real-browser tests cover the correction. No assertion was relaxed to accept cross-site traffic or weaken the accepted provider regressions.

## Independent gates

OpenBot and Dan must verify the final exact draft head, repeat 100+7 accepted checks and [S01–S32](../../p1-school-acceptance.md). Actual Windows execution, approved business inbox/follow-up/privacy/backup process, qualified content review and public release remain pending. Hosted staging is still blocked by the free project limit. School AI, external provider execution and shared trusted assessments remain disabled; Coarena remains unapproved. No production, deployment, main merge, paid services or outreach occurred.
