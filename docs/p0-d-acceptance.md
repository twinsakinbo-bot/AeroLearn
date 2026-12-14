# P0-D independent acceptance

Record final PR head SHA, actor, fixture, expected/observed outcomes and software versions. First repeat the **64 previously accepted P0-A/B/C criteria**. The new cases supplement that baseline; stub costs are simulated, not provider quotes or measured production costs.

Use a fresh separate checkout of `feat/p0-d-ai-cost-controls`. Follow [Windows prerequisites and safeguards](windows-local-staging.md), then:

```powershell
git clone --single-branch --branch feat/p0-d-ai-cost-controls https://github.com/twinsakinbo-bot/AeroLearn.git AeroLearn-p0-d-local
Set-Location AeroLearn-p0-d-local
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\scripts\Local-Staging.ps1 -Action Setup
.\scripts\Local-Staging.ps1 -Action Start
```

Open `http://127.0.0.1:4323/auth/login`. Keep `.local-staging/accounts.json` private. The operator can open `/app/institutional/ai-costs` (also linked from the operator's school-progress page); school staff/learners cannot read it. Use `dan` for a synthetic retail tutor request. Local Setup seeds an explicitly synthetic global budget/model, no live approvals or provider keys; school, background and external AI remain disabled. An existing expired/paused policy is not renewed/re-enabled by repeated Setup. Do not rerun Setup during revocation tests.

The helper `Invoke-LocalStagingApi.ps1` accepts `-Path /api/institutional/ai-costs` for context-free operator reporting/recovery commands. Its default school header narrows the report to that synthetic school; the UI shows the complete global/operator view. Do not enter real prompts, student work, invoices or provider credentials. Use the real integration test's private synthetic fixtures for cross-term caps and uncertainty reconciliation; a single laptop account cannot demonstrate all concurrency properties by clicking twice.

Stop with Ctrl+C, then `Local-Staging.ps1 -Action Check` and `-Action Stop`. Resume with `Start`. Never delete/reset financial records to resolve an uncertain provider result.

| # | Test | Acceptance |
|---|---|---|
| D1 | Verify accepted PR #6/integration baseline | Exact approved head merged only into integration; both integration workflows pass; main unchanged. |
| D2 | Inventory every endpoint/job/provider/retry | All eight inference routes use the central scope; background calls retain context; no model SDK/alternate transport exists outside the documented broker. |
| D3 | Call provider helper directly without route scope | Chat/audio denied before transport. The Node marker shim in this test is not an Auth emulator; real Auth is tested separately. |
| D4 | Use protected learner, even without school header or after withdrawal | All inference paths denied; no reservation/provider call. Existing learner protections remain regardless of feature switches. |
| D5 | Omit/forge school or term context as staff | Omission cannot become retail; invalid/mixed/foreign context denied. Body provider/model overrides do not set server authority. |
| D6 | Leave school AI switches off | HTTP and direct service-boundary checks deny; synthetic school budgets alone do not activate AI. |
| D7 | Exercise approved synthetic retail request | Original response shape works; plan/ownership/free quotas remain; no external provider request. |
| D8 | Try an unknown/unapproved/revoked model/rate/currency | Fail before transport; no fallback to an unapproved model or provider. |
| D9 | Exceed input bytes/context/image or output limits | Denied before inference. Default output cap is explicit. Audio has no guessed duration/price. |
| D10 | Compare full reservation and actual synthetic bill | Tutor fixture reserves 22,048 currency micros, settles 120; unused ceiling released once. Input/cached/reasoning categories do not double count. |
| D11 | Run concurrent requests at final budget boundary | One provider event succeeds; the other gets cap denial. Counters match immutable records; no overspend. |
| D12 | Run concurrent identical reservation/dispatch | One debit/dispatch; replay cannot run another provider request. Lost ACK never triggers an ambiguous send. |
| D13 | Settle concurrently/retry identical usage | Exactly one settlement, same result, no negative counters. Different usage/evidence returns conflict. |
| D14 | Race two different cohort/term policies for one school's daily funds | Shared school cap serializes both; no multiplication by terms/cohorts. Per-account daily limits also span all school terms. |
| D15 | Exhaust account calls, account cost, daily subcap, school daily cap, term cap or concurrency | Every cap fails closed; routing to another feature/fallback cannot reset it. |
| D16 | Cancel before dispatch | Release only never-dispatched reservation; request attempt remains counted. |
| D17 | Timeout/cancel/fail after dispatch with no reliable usage | Full exposure stays held/uncertain; no automatic free request or budget refund. |
| D18 | Return actual billed usage with a provider error | Settle those units; failed service is not assumed unbilled. Any fallback reserves again. |
| D19 | Return missing cached/usage or a new billing category | No guessed zero. Missing usage stays held; malformed/incompatible protocol pauses policy and revokes its price version. |
| D20 | Report usage above approved hard ceiling | Hold/pause/revoke; operator can recognize final actual liability from evidence, including over-budget invoice, without silently clamping or re-enabling. |
| D21 | Revoke staff/cohort/model or expire budget before queued dispatch | Dispatch denied using live DB state; no provider call. Existing dispatched liability can still settle safely. |
| D22 | Take counters offline/delete a required synthetic counter | New inference and financial totals fail closed; no partial/zero fabricated report. |
| D23 | Recover stale reserved versus dispatched events | After two minutes, only a never-dispatched reservation can release. After ten minutes, a dispatched event becomes uncertain and stays held. No provider replay. |
| D24 | Reconcile an uncertain event with final units/evidence UUID | Active owner-controlled operator only; once-only ledger/audit record; direct teacher/learner/config writes denied. |
| D25 | Settle after WAT midnight / with device and DB in another timezone | Original daily/term counters get the charge; no quota-window shift. |
| D26 | Read dashboard at 360px/desktop | School daily and term totals, source currencies, model/rate versions, caps, held/settled/uncertain and warning state agree with fixtures; no horizontal overflow. |
| D27 | Inspect report/ledger RPC arguments and screenshots | No Auth UID/contact, prompt, response, image, content hash or arbitrary provider text. System/learner accounting references stay distinct/private. |
| D28 | Exercise empty, loading, outage and revoked operator access | Truthful states; no stale rows after failed authorization; no export/ranking/AI-scoring additions. |
| D29 | Toggle warning approval / test thresholds | Disabled initially. Approved warning and optional-review pause include reserved exposure. No email or service purchase. |
| D30 | Rollback/off-switch rehearsal and baseline regressions | Inference fails closed, reconciliation records retained; do not restore unmetered provider code with usable keys. All prior 64 criteria, retail fixed workflows, draft Mathematics and shared-assessment restrictions remain. |

Use `tests/ai-cost-security.sql`, `tests/ai-cost-concurrency.mjs`, core/HTTP fixtures and `tests/e2e/ai-cost-controls.mjs` for exact vectors. The concurrency suite uses explicit PostgreSQL blocking barriers, not sleeps to guess a race. No real AI call or billable invoice check is authorized. After OpenBot and Dan independently verify the exact final head, request approval; do not infer rollout approval from green CI.

Provider review supplement: repeat all 94 original criteria plus the [preserved X01/X04 and additional provider-integrity cases](p0-d-provider-integrity.md). Authorized operator views now intentionally include allowlisted opaque provider references. No ordinary staff/learner view, prompt/response or personal-data exclusion is relaxed.
