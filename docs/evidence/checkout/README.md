# Synthetic checkout engineering evidence

Local validation for the P2-B candidate:

- `npm run lint`: no warnings/errors.
- `npm run typecheck`: passed.
- `npm test`: **120/120** passed (all 114 prior cases retained).
- `bash tests/run-database-tests.sh`: all migrations, original SQL/security and
  deterministic concurrency checks, plus the new rollback-isolated checkout
  lifecycle and cross-school/retail transaction-reference tests passed.
- `npm run test:http`: **106** original missing/invalid-token checks, **4**
  original disabled-retail probes and **8** additional disabled-checkout probes passed.
- `npm run test:checkout:e2e`: **22** real local Auth/API/Storage/Chromium groups
  passed with zero page errors and zero external browser requests.

`results.json` lists every authenticated group and the unchanged open independent
release gates. `lifecycle.json` retains the synthetic awaiting/rejected/resubmitted/
approved/renewed order snapshots, receipt revisions, reviewer decisions and expiry
proof. `build.txt` records the optimized loopback build. PNGs cover 360/1280 widths
in light/dark modes, actual rendered PDF pixels, selection/upload/pending status, rejection, confirmed welcome
and administrator review. Account, bank, receipt and transaction fixtures are
synthetic; there are no bearer tokens, signed receipt URLs or provider credentials.

CI recompiles the exact candidate and runs all prior jobs, including the original
real-Supabase and retail/Trust-Pass/mock-identity regressions, before the additional
checkout suite. Run logs and artifacts are the authoritative commit-specific CI
evidence. The checked-in local evidence does not replace those runs.

R38, L01, L09 and L10 remain **OPEN**. These engineering checks do not constitute
Dan's independent QA, OpenBot's security acceptance or owner merge/release approval.
