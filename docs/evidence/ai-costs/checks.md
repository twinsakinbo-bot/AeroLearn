# P0-D reproducible engineering evidence

28 November 2026 (Africa/Lagos). Branch `feat/p0-d-ai-cost-controls`, accepted integration baseline `266b5a5e0dfbe87a22d25e56d833d78a0d4ee63f`. The draft PR and its workflow runs identify the exact candidate commit. No independent P0-D acceptance or rollout approval is claimed.

Local environment: Node 24.22.3, PostgreSQL 17, Supabase CLI 3.4.0, Next.js 15.5.29 and Playwright Chromium. CI uses Node 22. All institutions, accounts, prices and model responses are synthetic. Provider keys are empty, in-process stub mode is restricted to guarded local development, and the external-provider DB switch stays false. **No billable provider request was made.**

| Reproduce | Engineering result |
|---|---|
| `npm test` | **77 passed, zero failed**, preserving 59 baseline tests and adding core finance/transport, typed HTTP and local-seed safeguards. |
| `npm run typecheck`, `npm run lint`, `npm run build` | Passed; responsive cost UI and server-only provider boundary compile. |
| `bash tests/run-database-tests.sh` | Twelve ordered migrations, fourteen SQL suites and all old concurrency/upgrade harnesses passed. |
| `tests/ai-cost-security.sql` | Exact reserve/settle/replay arithmetic, unknown prices and input/output bounds, protected/missing/foreign school context, per-account/day/term caps, optional-review pause, cancellation, private RPC/table denial, immutable prices, operator final evidence, stale accounting recovery, missing counters and above-bound actual reconciliation passed. |
| `tests/ai-cost-concurrency.mjs` | **Six explicit PostgreSQL row-lock barriers** passed: final funds, event replay, identical settlement, school-cohort revocation, shared school funds across different term policies and operator report versus allowlist revocation. Also proves cross-term per-account quota, fallback exposure retention and original-WAT-day settlement. |
| `node tests/ai-provider-direct.mjs` | Chat and audio helper calls without request scope rejected before transport. The child shims only Next's `server-only` marker; it is not an Auth emulator. |
| `npm run test:http` | 106 missing/invalid-token HTTP authorization checks passed. |
| `npm run test:institutional:http` | 16 production-mode school safeguards passed. |
| `node tests/mock-start-preflight-http.mjs` | 12 previous context/licensing-before-bank checks passed. |
| `node tests/teaching-gates-http.mjs` | Eight previous reporting gates passed. |
| `node tests/ai-cost-gates-http.mjs` | Three production-mode disabled-report/API/page gates passed, without provider keys. |
| `npm run test:integration:real` | Real GoTrue/JWT/PostgREST/RLS plus the entire P0-A/B/C workflow and new broker/counter/operator UI workflow passed. See `summary.txt` and `reconciled.json`. |
| `npm run test:pilot:e2e` | All existing 360px/1280px fixed-bank/draft/retry/results/history and 40-question Economics/timer cases passed. This older pilot harness uses its documented Auth adapter; it is distinct from the real-Supabase run. |
| `npm run desktop:check` | Desktop TypeScript and Vite build passed. |
| `npm run test:math-review` | Eight calculations passed, unchanged draft SHA-256 `00dd51de285a183ff37366c9df81bf3ce931c79b306884ef8cbc2a9c7b350240`; teacher approval pending. |
| PowerShell AST parser | Both staging scripts parsed. Actual Lenovo/Windows execution remains a separate gate. |
| `npm audit --audit-level=critical` | Passed threshold; four existing low advisories remain. No dependency/lockfile change. |
| `supabase db advisors --type security` (local default) | No new finance diagnostic. Existing accepted-baseline `public_profiles` definer-view and `doc_patch` search-path diagnostics remain separate. |
| `supabase migration list` (local default) | All twelve local migration versions match the isolated local database history. No hosted target used. |

Exact synthetic vectors:

- SQL fixture: 1,000 input ceiling + 10 output units at rates 1 / 2 currency micros per unit reserves **1,020**. Final input 80, cached 10, output 10 settles **95** once (`70 + 5 + 20`). An uncertain primary still holds 1,020; a separately priced 2,040 backup cannot fit a 2,500 budget after 95 settled.
- Two distinct school term policies compete for **one** school-wide 1,020 daily cap. One reserves; the other fails after the explicit school-budget lock barrier. An account cannot evade its school daily request quota by switching terms.
- Real broker: approved input ceiling 20,000 + 1,024 output at 2 micros reserves **22,048**, then explicit 80 input / 20 output / 0 cached settles **120**. Concurrent HTTP responses are one 200 and one 429 at the remaining-budget boundary. Caller-supplied provider/model strings do not select a transport or price.
- The real school fixture has **22,048 uncertain micros** still held with school/external AI switches off. An operator final-evidence retry creates one settlement. A claimed 100,000-input bound breach pauses the global policy, revokes its rate version, and final operator evidence recognizes **100,040** actual micros for that event. After the earlier settlements the global final total is **100,400**; the policy remains disabled and school uncertainty remains held.

Committed operator desktop/mobile captures show synthetic points in the workflow. The provider-integrity revision emphasizes operator-only correlation and exact-model proof; final ledger totals are asserted separately. CI captures its own workflow artifacts. Empty and restricted mobile screenshots are included. Full-page screenshots place the fixed mobile navigation at its viewport position; tests scroll and assert no horizontal page overflow. Deliberate timeout/cancellation/lost-ACK failures use stub providers, not a live upstream service. No browser automation failure is represented as an application success.

For a fresh unlinked Linux verification checkout with this repository's `aerolearn-security` local config (API `127.0.0.1:59321`, DB `127.0.0.1:59322`, app `127.0.0.1:4324`):

```bash
npm ci
npm --prefix desktop-app ci
npx playwright install --with-deps chromium
npx --yes supabase@3.4.0 start -x realtime,imgproxy,postgres-meta,studio,edge-runtime,logflare,vector,supavisor
npm run test:integration:real
npx --yes supabase@3.4.0 stop
```

Repeat only against a **disposable synthetic, unlinked local** database: `npx --yes supabase@3.4.0 db reset --no-seed --yes`. Never use reset on a shared/hosted/production environment. Do not run Next production builds and browser dev-server suites simultaneously in the same checkout. Windows reviewers should follow [D1–D30 and the guarded setup](../../p0-d-acceptance.md), not copy developer credentials.

The accepted 64 independent criteria must be repeated by OpenBot/Dan on the final head together with D1–D30. Hosted staging, actual Windows execution, real pricing/billing/media contracts, privacy/financial retention, and explicit rollout approval remain separate gates. School AI, shared trusted assessments, unapproved Mathematics publication and P1 remain disabled/unapproved.

## Provider-integrity revision

The reviewed `3daae4f` baseline above is superseded by the provider-integrity patch. See [exact changes, provenance, reproduction and new test evidence](../../p0-d-provider-integrity.md): 93 unit tests, thirteen migrations/fifteen SQL suites, seven finance lock barriers, preserved independent X01/X04 assertions and eleven nested-route cases. New CI links and exact head are in PR #7. The previous independent 94-check pass remains the baseline to repeat, not a claim of new independent acceptance.
