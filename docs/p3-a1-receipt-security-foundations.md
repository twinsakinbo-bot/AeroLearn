# P3-A1 — local synthetic receipt-security foundations

Baseline: `c869f1df4854f4a823e9d3504e51d0d9fe54d80b`. Branch: `feat/p3-a1-receipt-security-foundations`. Draft delivery to integration only for Dan and OpenBot. No merge is authorized. Additional infrastructure budget: **₦0**. Automatic Git deployment for this branch is disabled before its first push.

## Boundary and preserved dispositions

**There is no antivirus, sanitization engine, isolated parser, or real screening verdict in P3-A1.** The explicitly labeled fixture is a fixed watermarked PNG, not a rendering of the uploaded original. Even `simulated_clear` cannot authorize **any** payment decision for a protected account. No live payment/receipt, bank access, campaign activation, enrollment, outreach, hosted database change, deployment or paid resource is authorized. P3-A2 processor implementation is outside scope.

All earlier acceptance/evidence files and archived independent assertions are retained. P2-B remains **5 passed / 10 partial**; its three local B15 disabled-route observations remain passed, with broader hosted/institutional scope partial. P2-C remains **10 passed / 11 partial / 1 documentary (C21)**. R38, L01, L09, L10 remain **OPEN**, as do receipt quarantine/sanitization/malware screening, hard parser isolation and production-scale shared abuse/resource limits. These local engineering regressions do not close any of the seven gates or replace independent review. Previously declined independent gate checks are not invoked by the new suites; existing engineering CI and its assertions remain intact and separate.

No retention schedule, automatic deletion, finance reconciliation rule, grandfathered entitlement change or commercial policy is introduced. Existing purchased access, grants, history and historical financial records are not backfilled or rewritten. Synthetic resource budgets below are development fixtures, not production capacity promises.

## Architecture

```mermaid
flowchart TD
  A[Verified synthetic buyer] --> B[Existing account-bound receipt API]
  B --> C[Shared byte and queue reservation]
  C --> D[Bounded stream and SHA-256; no parsing]
  D --> E[Private immutable quarantine original]
  E --> F[Durable job and fenced processing lease]
  F --> G[Explicit local simulation helper]
  G --> H[Immutable simulated verdict and watermarked fixture provenance]
  H --> I[Authenticated labeled fixture download]
  H --> J[Payment decisions always blocked]
```

The additive migration introduces `receipt_security_private`: controls, simulated-only immutable policy versions, sticky synthetic account scope, account/global WAT-day original/ingress byte counters, body-read reservations, assets/jobs, immutable verdicts, immutable derivatives and append-only events. All tables have RLS and no browser/service-role direct schema/table grants. The public service-only command obtains actors from verified HTTP Auth; its fixture-worker actions additionally require a server-controlled admin role plus enabled payment-operator allowlist. There is **no HTTP worker, verdict, enrollment, policy, or stop endpoint**. Fixture actions are local test setup/owner maintenance only, not P3-A2's worker protocol. Hosted application environments are rejected by the server gate.

Migration defaults are off and enroll nobody. Local operation requires the existing checkout/retail synthetic loopback gates, `RECEIPT_SECURITY_FOUNDATIONS_ENABLED=true`, `RECEIPT_SECURITY_MODE=synthetic`, explicit sticky private account enrollment, and explicit database controls. Non-synthetic account enrollment is rejected. No general production enablement path is provided.

### Quarantine and publication

An upload reserves its UUID/account/order/MIME/maximum bytes before buffering. Existing authentication, ownership and shared attempt limits still apply. Unknown Content-Length reserves the full 5 MiB; a declared length cannot exceed that contract. A total 30-second body deadline supplements the 60-second upload reservation. The foundation path never runs PDF.js/Sharp on the submitted bytes. Digests and actual size are recorded before Storage writes; `upsert:false` and database object guards prohibit replacement/deletion. Lost Storage responses recover only exact bytes/digest. Completed retries retain the original revision and cannot replay accounting or change the current receipt.

The existing private `checkout-receipts` bucket is the quarantine store for protected accounts; it has no browser policies. Original P2-B receipt/order metadata is retained. Only a separate `receipt-safe-fixtures` bucket can be returned by protected download commands. Publication has separate durable verdict metadata and object storage: a missing output fails closed; replaying the same token-bound simulated verdict permits the helper to recover an interrupted object upload without adding another verdict. Download verifies the entire returned object's length and SHA-256 before serving it. Filenames, UI labels and response headers explicitly identify a simulation. No signed URL is returned to the UI. Original previews are withheld from protected forms; the student's source file is not decoded for the preview.

Policy changes invalidate reads from an older verdict. Reprocessing appends a new verdict/version and derivative, retaining the original and earlier history. Unknown, pending, failed, rejected, missing-output and stale-policy states cannot return original bytes. Review controls are hidden for protected orders and the database denies both approve and reject decisions. A simulated fixture is never a financial authorization. Existing unprotected **synthetic** checkout regression behavior remains the accepted baseline; it does not acquire production approval.

### Shared capacity and recovery

Default synthetic bounds: 20 MiB reserved/account/WAT day; 100 MiB global/WAT day; eight active jobs including uploads/queued/processing; two uploading reservations and two shared body-read slots; one processing lease; three processing attempts. Byte charges are conservative maximum reservations, retained after failure/expiry, with no automatic refund or deletion. Duplicate object IDs do not debit the original reservation twice. **Every HTTP body attempt, including retries and conflicting bodies, separately consumes shared ingress allowance and a body-read slot before buffering.** A changed Content-Length/transfer encoding on retry retains the original byte cap. Cleanup never refunds ingress bytes; unavailable cleanup holds capacity until audited recovery. New WAT days use distinct counters; historical counters remain. Reads and operations fail closed on missing/unavailable required data.

The command resamples its clock after authorization/row-lock waits before expiry or allowance-day decisions. A database control-row mutex serializes enrollment, foundation admission, leases, policy/stop changes and guarded financial commands, before profile/order locks. This intentionally conservative preview design is **not production-scale throughput validation**. Expired reservations still occupy slots until explicit audited recovery. Leases have a random token, owner, generation and policy; heartbeat is bounded to 60 seconds from lease start. Expiry/recovery/stop fences old publishers. An expired processing lease returns its finalized original to quarantine, unless the attempt limit is exhausted. An upload that never finalized cannot be promoted by a retry. There is no automatic infinite retry loop or detached background processor.

No claim is made that a lease terminates an OS process, caps physical RSS or measures ingress bytes outside the application. P3-A2 needs an independently reviewed kill/acknowledgement boundary before capacity is reused for real processes. Stored originals/derivatives/counters are retained; lifetime storage limits, cleanup, alerts, signature health, retention, legal holds and production ingress controls remain future approved work.

### Legacy dependency inventory

| Dependency | P3-A1 treatment for enrolled synthetic accounts | Remaining limitation |
| --- | --- | --- |
| `components/retail/legacy-upgrade.tsx` / `lib/storage.ts` / private `receipts` bucket | Restrictive RLS closes legacy inserts/selects; object trigger also prevents service-role writes/deletes of protected originals | Old signed links may remain usable until expiry; no claim of revocation or modification to saved URLs |
| `public.verification_requests` compatibility reads/writes | Restrictive RLS hides protected legacy rows; trigger blocks new legacy writes or rewriting/deleting their historical records | Records stay intact; no retention policy or destructive migration |
| `approve_pending_receipt` and old internal checkout bridge | Guarded wrapper blocks legacy approval; underlying bypass functions revoked including service role | No real-bank verification added |
| `request_trust_pass` | Sticky protection prevents new receipt-backed legacy passes even when feature controls are off | Existing independent rights remain intact |
| `/api/subscription/notify-receipt` | Server checks sticky protection and rejects notifications before legacy data lookup or external sending; check outage fails closed | General existing mail/automation policies are not expanded or certified |
| `/admin/subscriptions` and existing historical signed URLs | Protected browser receipt rows/objects unavailable; legacy approval RPC guarded | Service-role maintenance/export paths and previously issued bearer links require a separately approved historical migration before production |
| Existing unrelated accounts and financial records | No seed/backfill or policy adoption; previous regression assertions retained | Broader production migration remains outside this local scope |

No real historical receipts are imported. RLS cannot retract a file already downloaded or prove that a previously issued signed link expired. Production requires independent inventory, approved original-access handling and a verified link migration/drain procedure; never assume hiding a page supplies it.

## Explicit acceptance criteria

All criteria below concern **P3-A1 local implementation verification**, not independent acceptance or production gates.

| ID | Required outcome | Evidence |
| --- | --- | --- |
| F01 | Exact baseline, separate feature/draft PR, deployment disabled before push; main/integration unchanged | refs, `vercel.json`, PR |
| F02 | Default-off; synthetic-only exact loopback gate; all known hosting markers close it | unit matrix and local HTTP |
| F03 | Private RLS tables, verified actors, dual-role fixture operators, revoked internal bridges | SQL privileges/HTTP negative roles |
| F04 | Sticky enrollment; no rollback/un-enrollment escape to original or legacy paths | SQL and flag-off HTTP |
| F05 | Reserve bytes and account/order/ID before upload; bounded size/deadline; no parser invocation | unit/SQL, real HTTP opaque fixture |
| F06 | Original SHA/size recorded, immutable object/revision, identical lost-response retry; conflicting retry rejected | SQL and real Storage/HTTP digest comparison |
| F07 | Pending/rejected/failed/stale-policy content and database-stopped fixture reads unavailable; no raw or signed-URL fallback | SQL and authenticated HTTP |
| F08 | Explicit simulated-only policy/verdict; known watermarked output, original/derivative digest provenance | unit, SQL and real fixture download |
| F09 | Append-only versioned verdicts; no in-place replacement; exact replay recovers publication without another verdict | SQL and real Storage replay |
| F10 | Simulated result cannot authorize approve/reject or create a grant/decision | SQL and authenticated HTTP; unchanged profile |
| F11 | Atomic shared account/global byte allowance, idempotent object reservation debit, separately charged retry bodies; failed reservations remain charged | SQL and lock barrier |
| F12 | Shared queue/upload/body-read limits include all active reservations; bounded processing slots | SQL and deterministic barriers |
| F13 | Token/owner/generation/policy-bound leases, bounded heartbeat, late completion fenced after expiry/recovery/stop | SQL and barrier |
| F14 | Upload expiry is audited; processing retries bounded; unfinalized originals cannot be retried as finalized jobs | SQL |
| F15 | Legacy direct Storage/compatibility-row/approval/Trust Pass/notification escapes closed within enrolled scope | SQL/RLS and real HTTP/Storage |
| F16 | Database stop alone closes new protected read admissions with unchanged app configuration, preserving originals, derivatives, verdicts, financial/learning history and existing rights; admitted reads may finish | SQL ordering barriers and authenticated stop-only snapshots, separately from flag-off |
| F17 | Student/admin states and fixture download explicitly labeled; no source preview or approval control; narrow layout usable | authenticated Chromium 360/1280 and screenshots |
| F18 | Existing financial regression assertions pass unchanged; prior acceptance files untouched | dedicated SQL suite; repository diff |
| F19 | No secrets/raw content/tokens in new evidence or application logging; no external browser requests/page errors | test output and source review; not a blanket hosted telemetry certification |
| F20 | Operational limitations, reproduction and seven open gates explicitly recorded | this document and evidence index |

## Reproduction and evidence

- `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`.
- `npm run test:receipt-security:db`: fresh disposable PostgreSQL, every migration, unchanged payment/checkout/licence regressions, new foundation SQL suite and twelve explicit PostgreSQL lock barriers. No hosted credentials or published ports. This is not Auth/Storage HTTP evidence.
- With the already established disposable Supabase (`127.0.0.1:59321`, DB `127.0.0.1:59322`) run `npm run test:receipt-security:e2e` (it builds its own optimized application with the pinned local public configuration). The runner rejects hosted links and inherited application env files, creates reserved-domain synthetic users, exercises real Auth/JWT/Storage/Next/Chromium at `127.0.0.1:4341`, and uses only explicit simulated fixtures. It does not invoke R38/L01/L09/L10 independent gate scripts. Stop the local backend **with backup preserved** afterward; do not disable immutable-history triggers for teardown.
- `RECEIPT_E2E_DEV=1` selects a local development build for diagnosing only; optimized verification is recorded separately.
- Evidence: [`evidence/receipt-security/README.md`](evidence/receipt-security/README.md). Runtime source digests exclude evidence to avoid self-reference; final commit CI identifies the exact delivered revision.

## Operational rollback and limitations

Owner-controlled local rollback uses the existing service-only fixture command `stop` with an authorized synthetic operator (or direct owner maintenance disabling uploads/processing and fencing active leases). It preserves scope enrollment, originals, byte counters, verdicts, derivatives and all prior financial/learning records. Keep the security migration, guarded wrappers and restrictive policies installed. Turning off the server flag returns unavailable for fixture downloads/uploads and does not select the old original path. Do not roll back to pre-security application/database versions for protected data. No destructive down migration is supplied.

### Emergency-stop delivery guarantee (A1-10 correction)

The database `stop` command alone disables subsequent **protected fixture read admissions**, uploads and processing, with the server feature flag still enabled and the same application process running. `receipt_read` requires the existing singleton controls row with uploads, processing and fixtures all enabled. Missing controls or pausing any of these closes delivery with SQLSTATE `55000` / HTTP **503** after normal authentication/ownership checks. Other authorization errors retain their existing status. Sticky enrollment, legacy barriers and payment-decision denial remain installed; a stopped protected read never falls back to an original or legacy URL.

Read authorization and stop use the **same unchanged control-row lock**. The guarantee begins when the stop transaction **commits**, not when it is requested. A read admitted before stop acquires that lock may finish its Storage fetch/HTTP response after stop commits. A read waiting behind stop, or started after stop completes, fails closed. P3-A1 does not cancel already-admitted downloads, terminate network sockets, or recall downloaded bytes. Responses remain private/no-store, with no signed URL. This is an admission guarantee, not a promise of zero response bytes after the stop timestamp. Owner maintenance that deliberately re-enables the database controls permits fixture admission again; restarting the app or changing its flag alone does not do so. Server flag-off remains a separate tested barrier.

Stop retains original/derivative bytes and metadata, immutable verdicts, all financial records, seeded learning history, existing entitlements and sticky protection; its existing job-fencing/audit behavior is unchanged. New engineering tests cover both lock orderings and database-stop-only HTTP **200 → stop → 503**, with no app restart/configuration change, plus separate flag-off with database controls enabled.

Independent **A1-10 remains a recorded failure** against `25d20defb24a6fd967571c02be5cb3cfdb5ae9ee`, QA commit `da15ddb2f436be8f9c60bb238a7c16f09351ad5c`: [original failed run/job](https://github.com/twinsakinbo-bot/AeroLearn/actions/runs/46338255018/job/141583519420). The earlier engineering regression combined database stop and server flag-off and did not establish this contract. This correction supplies engineering evidence for independent review; it does not rewrite that failed result. **A1-07 remains partial**, with no confirmed application defect; serialization/capacity controls are unchanged. See [correction evidence](evidence/receipt-security/stop-correction/README.md).

No VPS, scanner, container isolation, signature updates, external service, hosted changes, retention job, finance-policy implementation or new production route is included. Shared controls are foundations, not tested production capacity. Physical devices, actual assistive technology, Windows/hosted acceptance, curriculum/rights, consent and commercial decisions remain outstanding. Dan and OpenBot must independently review this draft before a fresh owner integration decision. P3-A2 and every release/activation action remain unauthorized.
