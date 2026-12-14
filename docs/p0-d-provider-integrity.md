# PR #7 provider-integrity patch

## Independent baseline and preserved failures

OpenBot returned CONDITIONAL PASS at `3daae4f42002147eb066c77f2781da26d345a11e` (two medium, one low). Dan passed the original 94 criteria and independently reproduced header-reference loss (X01) and requested-rate settlement of an unexpected served model (X04): [failed job](https://github.com/twinsakinbo-bot/AeroLearn/actions/runs/46184004972/job/141099976546), source commit `f2ffbeaf303e123e99a2a29186b9430d6a08d619` on `qa/independent-p0d-pr7-finance`.

`tests/qa/provider-regressions.mjs` retains Dan's X01 and X04 assertion expressions, failure messages and expected amounts **verbatim**, plus X02/X03/X07/D18. The provider payloads/scenarios, one-send and one-event assertions are unchanged. `tests/qa/provider-contract.mjs` only adapts the finance mock to the new exact-model reservation ACK and observation transition; this is not a replacement provider or weakened assertion. The original provider fixture is archived byte-for-byte at `tests/fixtures/independent-provider/provider-contract-original.mjs.txt`, SHA-256 `ac992c95a50de6c871420737c244f38bb29582e6534829e4a88ecf86672adad9`.

As a negative control, the same protocol-adapted fake fixture was run against the original `3daae4f` provider/core sources in a temporary local directory: the unchanged X01 and X04 assertions still failed (the substituted call settled 120,000). Both pass against the revised broker. This verifies that the adapter updates do not mask either reproduced defect. No live transport was available.

GitHub's log-download redirect returned 403 in this environment. The actual assertion/fixture files were retrieved from the failed run's exact commit through GitHub's contents API. No inaccessible log contents were invented. Dan's full independent finance suite was not edited or claimed as rerun; final independent acceptance must repeat the 94 baseline criteria and provider cases on the revised head.

## Exact changes

1. The shared transport observes response headers **before its first body read**, persisting only validated opaque identifiers from `x-coarena-request-id`, `x-request-id`, `request-id`, and later `body.id`. UUIDs, bounded recognized request/completion prefixes and bounded hexadecimal references are accepted. URLs, authorization/cookie values, duplicate comma-joined headers and malformed identifiers are omitted; direct malformed RPC metadata is rejected. No arbitrary header, credential, prompt, response text or substitution reason is stored.
2. Event references merge monotonically by allowlisted source. A different value for an existing source conflicts; identical observations/settlements are idempotent. The legacy primary reference is retained instead of overwritten with null during settlement/reconciliation. Only the existing active-operator report/view exposes correlation; student/staff reports and learner AI replies do not.
3. The approved immutable price's exact `model` is the served-model contract. Reservation ACKs pin that model and `exact-model-v1`; no alias or substitution approval is inferred. Inspect `x-coarena-model`, `x-coarena-substituted-from`, `x-coarena-substituted-to`, presence of `x-coarena-substitution-reason`, and `body.model` where present. Any announced substitution, unexpected/malformed model, header/body conflict or missing required served-model proof retains uncertainty, pauses the policy and revokes that price version. Unapproved model strings/reasons are not copied to finance storage; matching evidence and an integrity-failure flag suffice for diagnosis with the opaque provider references.
4. Model proof is required before any **new** settlement at the pinned rate. A mismatched response never reaches the learner, even if it contains otherwise valid choices/usage. Reconciliation cannot overwrite observations or price an integrity-conflicted event at the requested model's rate. Historical charges are retained; no old event is retroactively certified as model-verified. Duplicate historical settlements remain non-charging retries.
5. A non-streamed HTTP 200 `error` envelope (also `type:error`/`success:false`) is a failed provider operation. Reliable billable units from a verified exact model are still settled, including HTTP errors; missing usage stays held. Missing cached-category information is not assumed zero. Read/parse failures and timeouts after headers preserve already-captured references. No raw parser/provider error text is propagated into finance telemetry.
6. Authorization, quota, pricing and accounting/infrastructure errors remain typed and non-retryable through nested quiz/flashcard/question-review/grounding catches and the outer request wrapper. A handler cannot conceal a fatal broker failure behind HTTP 200. A request with unresolved provider billing cannot redispatch automatically. A fresh independently budgeted fallback is eligible only for an explicit allowlisted transient provider error with verified, finalized billing; an ambiguous network/read failure is not such evidence. No-answer and audio failures are also retained by the shared failure boundary. Existing lesson retry exhaustion preserves the last typed error. Unusable quiz/flashcard responses are no longer copied into debug logs.

The public [Coarena OpenAPI contract](https://coarena.ai/api/openapi.json), read without credentials or inference calls, documents substitution headers and late responses that commit HTTP 200 and may subsequently return an error envelope. It also states prompts/replies are retained regardless of the client store flag. Reading those docs is **not** provider approval. Coarena remains unapproved for student-facing inference. School and external execution remain disabled; all provider tests are in-memory fakes or the guarded local stub.

## Migration, security and rollback

Append-only migration thirteen: `20261128200039_provider_integrity.sql`, after `20261128190437_ai_cost_controls.sql`. It adds private correlation/model-observation columns and constraints, a bounded opaque-reference validator, and replaces the scoped reserve/transition/report/reconcile functions. Original migrations, monetary records, currency/rate versions, balances and grants are not rewritten. Existing data gets no fabricated provider references or model proof. Existing grants, private-schema RLS, live operator locks, actor/context checks and school→budget→event lock order are preserved.

The model-integrity check is repeated under the transaction lock during reconciliation, preventing a stale precheck from authorizing the requested rate after conflicting evidence arrives. The extra deterministic barrier verifies correlation/settlement racing a duplicate uncertainty transition does not lose its reference or duplicate charges.

Rollback by disabling AI execution and retaining the patched broker, metadata, holds, prices and settlements. Do not enable the older broker, delete liabilities, drop columns or mark model-conflicted events free. Unknown/mismatched-model repricing and invoice corrections require a separately reviewed workflow; this patch deliberately cannot invent an approved replacement rate. A database outage can prevent a new observation from being acknowledged; the broker retains dispatched liability, attempts to persist its validated observation with the uncertainty transition, never speculatively resends and does not assume zero cost. No new queue/service is added.

## Reproduction and exact engineering evidence

On the revised candidate, run:

```bash
npm test
node --import tsx tests/qa/provider-regressions.mjs
node --import tsx tests/qa/provider-errors.mjs
node tests/ai-provider-direct.mjs
bash tests/run-database-tests.sh
npm run typecheck
npm run lint
npm run build
npm run test:http
npm run test:institutional:http
node tests/mock-start-preflight-http.mjs
node tests/teaching-gates-http.mjs
node tests/ai-cost-gates-http.mjs
npm run test:integration:real
npm run test:pilot:e2e
npm run desktop:check
npm run test:math-review
```

Use the existing guarded disposable local Supabase setup, never a hosted/production target. Keep build/start/dev suites sequential in one checkout. The complete CI runs these checks, including the two preserved independent provider runners.

Observed locally: **93 unit tests passed** (77 existing plus 16 provider-integrity cases); Dan's preserved X01/X02/X07/X03/X04/D18 cases passed; eleven actual nested-route/failure-wrapper cases passed; all thirteen migrations, fifteen SQL suites and **seven** finance concurrency barriers passed alongside every prior security/concurrency suite. Production-mode checks passed: 106 authorization checks, 16 school safeguards, 12 mock preflights, eight teacher gates, three cost gates. Real local Auth/PostgREST/RLS/browser and the full retail/school/mock/report baseline passed. Desktop/typecheck/lint/build and all eight unchanged draft-Mathematics calculations passed. No dependency or lockfile was changed. Existing four low npm advisories and baseline advisor diagnostics remain separate; no new finance advisor diagnostic appeared.

UI screenshots/evidence under `docs/evidence/ai-costs/` show the authorized operator view with opaque correlation and model-proof status at desktop/360px. These are synthetic accounts/events. Original baseline screenshots from unrelated features are retained. CI supplies fresh artifacts for the exact revised head.

## Independent verification supplement

Repeat the original 94 criteria. Then verify:

- X01 success and uncertain/late-error paths retain a header-only opaque ID; no body ID is needed.
- Malformed/unallowlisted headers and arbitrary provider text are never retained; valid header/body identifiers coexist without overwriting.
- Body read/parse failure and timeout after headers retain the ID and liability, with no automatic fallback/redispatch.
- X04 conflicting/unexpected/substituted served models cannot return content, settle or reconcile using the requested rate; policy and price pause/revoke once, without guessed model certification.
- Late HTTP 200 errors are failures; verified reliable billed units still settle once, unknown usage stays held.
- Duplicate observations/settlements/uncertainty preserve correlation and balances; mismatched observation retries conflict.
- Active operators alone can view correlation; ordinary staff/learners and their AI replies cannot. Operator fields are the explicit authorized exception to the former blanket no-provider-reference projection; contact, prompt, response and personal-data exclusions remain unchanged.
- Nested authorization/budget/infrastructure failures retain status/type, cannot become HTTP 200 and cannot trigger JSON retry, backup model or speculative redispatch.

Request OpenBot and Dan's final verification of the exact revised commit. No approval, merge, deployment, production access, live provider request, spending, P1 or content publication is authorized.
