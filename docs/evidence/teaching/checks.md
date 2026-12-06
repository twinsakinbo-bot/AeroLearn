# P0-C reproducible engineering evidence

Date: 28 November 2026 (Africa/Lagos). Candidate branch: `feat/p0-c-teacher-dashboard`, based on accepted integration `23298c139aebbcf73c2aab325e2e3aa69b38cc19`. The draft PR and its Actions runs identify the exact candidate commit; independent acceptance is still pending.

Local verification uses Node 24.22.3, PostgreSQL 17, Supabase CLI 3.4.0, real local GoTrue/PostgREST, Next.js 15.5.29 and Playwright Chromium. CI uses Node 22. Only synthetic schools/accounts/content were used. No hosted project, production migration, deployment or paid service was used.

| Reproduction | Observed result |
|---|---|
| `npm test` | 59 passed, zero failed; includes strict teaching contracts, HTTP transport/errors and WAT midnight tests. |
| `npm run test:plans` | 4 passed; also included in the 59-test suite. |
| `npm run lint` / `npm run typecheck` / `npm run build` | Passed. |
| `npm audit --audit-level=critical` | Passed threshold; four existing low advisories, no dependency changes. |
| `bash tests/run-database-tests.sh` | All eleven ordered migrations and thirteen SQL suites passed, including all prior regression suites, payment migration upgrade checks and concurrency harnesses. |
| New `teacher-report-security.sql` | Prospective setup/content/version checks, scoped reads/writes, immutable records, duplicate/unfinished/forged-history exclusion, withdrawal and same-JWT revocation passed. |
| New `teacher-report-reconciliation.sql` | Independent raw-ledger vector: 4 enrolled, 3 current, 1 withdrawn; 3 activated, 2 current activated; selected WAT day active 2; both 1, exactly-one 2, none 1; pending 4/current 3; correct 14/20. Midnight boundaries with Honolulu DB timezone; 55 participants paginate 50+5; above 5,000 fails without partial totals. Passed. |
| New `teacher-concurrency.mjs` | Four deterministic `pg_blocking_pids` barriers passed: start identity, first final submission, learner revocation and shared report versus teacher removal. Retail balances unchanged. |
| `npm run test:http` | 106 missing/invalid-token authorization checks passed. |
| `npm run test:institutional:http` | 16 production-mode safeguard checks passed. |
| `node tests/mock-start-preflight-http.mjs` | 12 existing licensing/context-before-bank checks passed. |
| `node tests/teaching-gates-http.mjs` | Eight production-mode switch/page/API gates passed, without backend calls. |
| `npm run desktop:check` | TypeScript and Vite desktop build passed. |
| `npm run test:pilot:e2e` | Existing 360px/1280px bank/draft/retry/review/history checks, 40-question Economics workflow and timer expiry passed. This older harness uses its documented Auth adapter. |
| `npm run test:integration:real` | Real local Auth, JWT, PostgREST, RLS, retail/history, P0-A/P0-B licensing and new teacher/learner workflow passed. See `summary.txt` and `reconciled-counts.json`. |
| `npm run test:math-review` | All eight calculations passed; unchanged draft SHA-256 `00dd51de285a183ff37366c9df81bf3ce931c79b306884ef8cbc2a9c7b350240`; teacher approval pending. |
| PowerShell parser | Both local staging scripts parsed successfully. Actual Lenovo/Windows execution remains a separate gate. |

The database harness creates/removes its own portless disposable Docker container. For the **real** suite, use a dedicated unlinked checkout and the repository's local Supabase config (`aerolearn-security`, API `127.0.0.1:59321`, DB `127.0.0.1:59322`):

```bash
npm ci
npm --prefix desktop-app ci
npx playwright install --with-deps chromium
npx --yes supabase@3.4.0 start -x realtime,imgproxy,postgres-meta,studio,edge-runtime,logflare,vector,supavisor
npm run test:integration:real
npx --yes supabase@3.4.0 stop
```

The real suite requires a fresh disposable local database. For a repeat only in that synthetic, unlinked project, `npx --yes supabase@3.4.0 db reset --no-seed --yes` resets its fixtures. Never use reset against an existing shared/hosted/production environment. Credentials are generated locally and must not be committed. Windows reviewers should instead follow [the dedicated guarded setup](../../p0-c-acceptance.md).

Screenshots: teacher at 360px/1280px, empty/error/restricted mobile states (loading is asserted by the browser test), operator desktop setup and learner mobile worked review. Browser tests inject a delayed report, a 503 report outage and a lost response **after** successful submission, then verify recovery. These are deliberate tests, not observed service defects. A local disk-exhaustion issue during stack initialization was resolved by clearing generated caches, then recreating the disposable synthetic stack; see [engineering notes](../../p0-c-teacher-dashboard.md).

The previous 38 independent checkpoints are not claimed as independently repeated by engineering CI. OpenBot and Dan must rerun that baseline plus [C1–C26](../../p0-c-acceptance.md) against the final PR head. Hosted staging is still unavailable under the free-project limit; shared trusted assessments, Mathematics publication, real-student onboarding, deployment and P0-D remain unapproved.
