# P3-A1 integration CI correction

This focused follow-up starts at integration merge `143b6858917f4d315b37818be77d7ff68e923964` (tree `8940164de75a439d44c8c679589daf58c2fb5bc7`). It does not revise the approved P3-A1 implementation or independent acceptance criteria.

## Retained failure evidence

- [Integration push 47672082294](https://github.com/twinsakinbo-bot/AeroLearn/actions/runs/47672082294): three jobs passed; web failed at the critical dependency audit and database failed at the receipt-security runner.
- [PR run 47672088474](https://github.com/twinsakinbo-bot/AeroLearn/actions/runs/47672088474): four jobs passed; web failed at the same audit.
- The audit identified `cross-spawn` 7.0.6, including GHSA-ghv9-86vm-4v8m, GHSA-m6qr-m48x-3xhh and GHSA-w3gc-668g-rf8f. Only that transitive lockfile entry is updated, to 7.1.2; the critical audit threshold is unchanged. Other existing advisories are not claimed resolved by this correction.
- The database job reported a missing PostgreSQL Unix socket immediately after starting its isolated receipt-test container. The old runner probed socket readiness, which may accept the image's temporary initialization server before its shutdown/restart. The accepted general database runner already waits for TCP readiness. The receipt runner now does the same and performs a final readiness check so an exhausted wait cannot proceed to migrations.

## Focused regression evidence

`tests/receipt-db-startup.test.ts` invokes the real runner against a deterministic fake container lifecycle. It models socket-only initialization followed by final TCP readiness, and a server that never becomes ready. Both regressions fail against the unchanged baseline runner and pass after the correction. SQL is admitted only after final readiness; startup failure denies SQL and still invokes cleanup. These tests run through the existing `npm test` command.

Local verification after a clean script-disabled install:

- `npm audit --audit-level=critical`: passed, zero critical advisories, no `cross-spawn` advisory (15 other existing advisories remain: five low, nine moderate, one high).
- Lint and TypeScript checks: passed.
- `npm test`: 167 passed, including both new startup regressions.
- Optimized production build: passed; generated service-worker output excluded from the correction.
- `npm run test:receipt-security:db`: fresh isolated PostgreSQL 17 container, all migrations, existing financial/receipt SQL regressions and all twelve actual receipt-security lock barriers passed. Container removed on exit; no host database port or hosted backend used.

The correction branch is explicitly excluded from automatic Vercel deployment before publication. No application, migration, financial assertion, receipt-access policy or independent acceptance artifact is changed.

## Dispositions preserved

This is an engineering correction, not new independent acceptance or production approval. Independent P3-A1 acceptance remains **3 passed / 6 partial / 1 not run**, including **A1-07 partial**. Preserve the [historical A1-10 failure](https://github.com/twinsakinbo-bot/AeroLearn/actions/runs/46338255018/job/141583519420) and [subsequent exact-head independent PASS](https://github.com/twinsakinbo-bot/AeroLearn/actions/runs/47666266594/job/146134843913). OpenBot remains CONDITIONAL PASS with zero new Critical, High, Medium or Low findings; that review was source inspection and CI cross-checking, not personally executed runtime verification.

Previously admitted reads may finish after emergency stop. No stop, allowance, publication, entitlement or payment semantics change. All prior phase dispositions and evidence remain intact, including P2-B's ten partial criteria and P2-C's retained dispositions.

All seven mandatory production gates remain **OPEN**:

- R38, L01, L09 and L10.
- Receipt quarantine, sanitization and malware screening.
- Hard parser isolation.
- Production-scale shared abuse/resource limits.

No merge into integration or main is authorized by this correction record. No production access, deployment, spending, receipt-access policy change or P3-A2 implementation.
