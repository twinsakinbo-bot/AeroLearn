# P0-C independent acceptance

Record the exact PR head SHA, software versions, actor, fixture, expected and observed result. Repeat all **38 previously accepted P0-A/P0-B checkpoints** first. The cases below supplement that baseline; CI and synthetic screenshots are not independent review or release approval.

Use only synthetic institutions/accounts. No deployed/production target, real learner roster, payment service or new content publication. Shared trusted assessments and school AI stay disabled. Mathematical drafts remain unapproved.

## Local Windows candidate setup

Use the existing [Windows prerequisites and endpoint safeguards](windows-local-staging.md), with a new dedicated checkout of this branch:

```powershell
git clone --branch feat/p0-c-teacher-dashboard --single-branch https://github.com/twinsakinbo-bot/AeroLearn.git AeroLearn-p0-c-local
Set-Location AeroLearn-p0-c-local
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\scripts\Local-Staging.ps1 -Action Setup
.\scripts\Local-Staging.ps1 -Action Start
```

Open `http://127.0.0.1:4323/auth/login`. Generated `.local-staging/accounts.json` contains separate `operator`, schoolAdmin/teacher/learner A/B and `dan` credentials plus cohort IDs. Keep the file private. Setup applies eleven migrations and enables the three switches **only in the allowlisted synthetic local project**; no term/program is auto-approved or backfilled. It rotates fixture passwords/reactivates memberships, so never rerun Setup during a withdrawal/revocation test. Inactive schools are not automatically reactivated.

First use the accepted P0-B licensing UI to manually draft/approve/activate a synthetic A term for its `Synthetic SS3` cohort. The operator's **School activities & progress** navigation (or `/app/institutional/teacher`) opens setup. Load Economics, choose 5–8 items for each of two activities without overlap, set titles and a window inside the term, then assign. These seeded questions are clearly labelled **software fixtures, not teaching material**. Refresh programs if needed; record a privately distributed invitation for alias `SYN-A`, issue/redeem its code using P0-B. No email is sent. Use separate browser profiles for each actor.

Teacher A opens `/app/institutional/teacher`. Learner A opens `/app/institutional/activities`. To exercise richer counts, use the CI real-Supabase three-learner fixture and independent SQL fixture rather than inventing additional accounts or claiming a one-learner Windows example tests every aggregate. The existing `Invoke-LocalStagingApi.ps1` helper can make authenticated context reads and POST commands to `/api/institutional/teaching` with matching `X-Institution-Id`; command shapes are in `lib/institutional/teaching-contracts.ts`.

Stop the app with Ctrl+C, then run `Local-Staging.ps1 -Action Check` and `-Action Stop`. `Start` resumes synthetic state. Do not reset a database to work around a payment-reference collision; reconcile separately as documented by P0-B.

## Added acceptance cases

| # | Action | Required result |
|---|---|---|
| C1 | Start candidate with either reporting/master switch off | API disabled; pages render not-found; no backend business calls. DB switch independently blocks direct RPC. |
| C2 | Teacher A opens school/cohort selectors | Assigned A cohorts only; no B cohort or unassigned A cohort. No site-admin privilege required. |
| C3 | Teacher attempts program creation, content lookup or invitation writes via direct RPC | Denied. Operator alone cannot read learner progress without a separate staff assignment. |
| C4 | Operator configures two prospective versions from approved public revision rows | Atomic assignment, immutable snapshot/hash and first roster; no existing quiz/history certified. Draft/missing/unexplained/private trusted content rejected. |
| C5 | Retry program creation with same identity/payload, then changed payload | Same program, no duplicate roster/activities; changed identity payload rejected. |
| C6 | Record the same learner invitation twice | One recorded invitation/audit event only. Unrecorded invitations are disclosed as unknown, not inferred from seats or codes. |
| C7 | Compare roster against enrolled, current, activated-ever/current and active definitions | Exact sources and denominators match. Non-activated learners remain in enrolled denominator. No login/XP inference. |
| C8 | Start learner activity without a current exact-term entitlement | Denied; protected membership/cohort/term must all be live. Own completed review may remain while membership is valid. |
| C9 | Start a valid activity; inspect initial response and direct data access | Fixed version and four choices; no active answer keys/explanations. Private tables/generic document writes denied. No trusted/shared mode. |
| C10 | Submit incomplete/invalid answers, forged score/version/identity or foreign attempt | Rejected; no completion. All answers validated and score computed server-side. |
| C11 | Complete activity one, retry concurrently / after a lost successful response | One immutable result and completion only; retry returns the same score. Selections remain on a failed browser response. |
| C12 | Complete the second activity; leave another learner's attempt unfinished | Exactly-one/both/neither and pending counts reconcile; unfinished attempts do not count. |
| C13 | Change the public bank after assignment | Assigned version and old/new completed results remain unchanged. Editing/deleting assigned/event records fails. |
| C14 | Insert synthetic forged legacy history / XP using fixture-owner test setup | No effect on teacher completion, activity timestamps or subject scores. Never use real student data for this test. |
| C15 | Withdraw/remove a learner after a valid completion | Original denominator and prior valid result retained, withdrawal/current totals explicit; no new school submissions/review with revoked membership. |
| C16 | Remove/revoke teacher membership or cohort assignment using the same JWT | Immediate denial on the next report; stale report rows cleared. Other assigned cohorts remain scoped correctly. |
| C17 | Request A report as B staff, learner or unassigned teacher; mix cohort/program/school IDs | Denied at DB/RPC/API boundaries without contact/answer leakage. |
| C18 | Open configured empty cohort / cohort with no assigned program | Distinct truthful empty states; zero enrolled with unavailable performance versus no prospective activity data. |
| C19 | Select WAT day while device/DB timezone is elsewhere | Midnight inclusive, next midnight exclusive. Completion remains full-program; active subset and denominator are labelled. |
| C20 | Compare independent 4-learner ledger fixture to report | Exactly 4 enrolled, 3 current, 1 withdrawn; 1 both, 2 one, 1 none; 14/20 answers and all named denominators match. |
| C21 | Paginate independent 55-participant fixture | 50 then 5 rows, same whole-program totals. Above 5,000 returns capacity error, no partial totals. Context bounds fail clearly rather than truncating cohort counts. |
| C22 | Inspect teacher UI/RPC payload at desktop and 360px | Pseudonymous aliases/opaque references only, no student contact/Auth IDs/keys/choices/explanations, no rankings, AI grading or export. No horizontal page overflow. |
| C23 | Observe delayed/injected-error and revoked access responses | Clear loading/error/restricted states; retry recovers only under live authorization. Record injected faults separately from real application failures. |
| C24 | Reload learner's submitted work | Own fixed explanation and result persist; foreign learner and teacher report cannot obtain its answer payload. |
| C25 | Repeat old retail subscription/code/mock/reward workflows | Existing behavior and security unchanged. Assigned work consumes no retail allowance or reward. |
| C26 | Toggle reporting switches off and roll app back to accepted baseline | Reports/commands fail closed; records and financial reservations retained; no destructive rollback. |

Use the four explicit PostgreSQL lock barriers in `tests/teacher-concurrency.mjs` to reproduce concurrent start/retry, first-final-submission, learner revocation, and shared-report-versus-teacher-removal behavior. Do not call a local Auth adapter a real Supabase test: the real job uses GoTrue/PostgREST/RLS; the legacy pilot harness uses a documented adapter.

After OpenBot and Dan independently verify the final head, request approval. Do not merge, deploy, publish draft content, start P0-D or enable shared assessments based on CI alone.
