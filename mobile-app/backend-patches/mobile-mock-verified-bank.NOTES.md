# AeroLearn mobile exam backend integration (review candidate only)

Base web commit: `e19e97458575303e3f3d03af0b5531e6b5321404`. The local patch `mobile-mock-verified-bank.patch` changes only the existing mock availability/sitting API and its bank adapter, durable engine and regression tests. No migration, production data, feature flags, provider credentials, or remote refs changed.

## Safety finding corrected
Before this patch, the durable sitting builder filled short bank sections with synthetic questions and could mark a mixed sitting as live_bank. Bank normalization fabricated approval metadata and default years on historical imports. Strict full sittings now require an explicitly reviewed historical provenance object, a nonblank origin, exact board and real year, answer and explanation, four distinct choices and supported plain-text content. Duplicate question text and IDs are removed. Full sitting fails before quota reservation on short inventory or wrong requested year; no synthetic fallback is admitted. Backend capability is `verified_bank_v1`. Production/default availability no longer falls back to simulated inventory. Synthetic development-only durable testing requires explicit `AEROLEARN_ALLOW_LOCAL_SYNTHETIC_MOCKS=1`, NODE_ENV=development and absence of VERCEL_ENV; mobile always requests the strict policy. Existing previous attempts are identified as source-unverified unless they were admitted under strict policy. Legacy ALOC imports lack explicit reviewed provenance and remain unavailable for strict mocks. The patch does not independently establish content licensing or approval and never creates such an approval record.

## Mobile
- Authenticated availability, WAT quota, history and existing attempt resume via existing routes.
- JAMB 180 and WAEC 50 full objective starts only with exact saved selections, verified capability and verified complete server inventory; other boards/unverified inventory blocked.
- Server-side per-answer save, absolute countdown based on server remaining duration, idempotent start key, server grade/submit and review/history. No answer key rendered in an active sitting. Compact overlay calculator for JAMB/WAEC does not stop/reflow timer or question.
- AI practice call to existing server quota/subject-gated endpoint only if `EXPO_PUBLIC_ENABLE_AI_PRACTICE=1` after separate privacy/hosted verification. Default off. AI questions are original generated practice, not official historical papers. Practice score stays in-session because no independently verified idempotent practice-result persistence endpoint exists.

## Verification
- TypeScript mobile and web compilation passed.
- All 119 current local web test cases passed using `node --import tsx --test tests/*.test.ts`; npm's tsx CLI IPC socket blocked in sandbox.
- Three mobile data-contract tests passed using `node --test tests/exam-contract.test.mjs`.
- Exact screen source exercised in a separate explicitly synthetic browser harness at 360×800 JAMB and 390×844 WAEC: simulated catalogue blocked; full start, answer save, calculator arithmetic 8+4=12 without question reflow, leave/resume, submit, review and history passed; no external requests or browser errors. This was NOT a hosted backend test; no actual provider/student data or AI was used.
- Durable feature flag, production database schema, licensed verified content inventory, client auth/OAuth, and native physical devices require separate release verification. The current production backend was not touched.
