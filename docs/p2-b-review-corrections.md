# P2-B focused review corrections

Starting candidate: `d36b923104016a0dcde1ca79cc550facc0c74e4f`, draft PR #10.
OpenBot reported CONDITIONAL PASS (0 Critical/High/Medium, 2 Low); Dan's
independent acceptance is incomplete. This update supplies engineering
corrections and regressions, not independent acceptance.

The original P2-B acceptance criteria and all earlier criteria are unchanged.
**R38, L01, L09 and L10 remain OPEN.** The PR stays draft pending independent
QA/security review and explicit owner authorization. Checkout stays disabled by
default, restricted to isolated synthetic accounts and loopback infrastructure.
No production activation is authorized or implemented.

## Corrections and targeted evidence

| Correction | Result | Regression |
|---|---|---|
| Clipboard feedback | Every bank-detail copy has visible, polite, atomic live-region success/failure feedback. Repeated successes update the announcement. Missing/denied clipboard access offers a labeled readonly field, focus-to-select, keyboard and device-menu copying instructions. | Authenticated Chromium success/denial/missing-API, live-region semantics, repeat announcement, keyboard selection and mobile overflow checks; synthetic screenshots. |
| PDF validation | Checkout uses pinned maintained PDF.js 6.5.438 in a separately terminated Node worker. It parses page content and decoded document/page actions, fields and attachments. Escaped names and compressed scripts/files cannot bypass parsing. The old literal marker check remains only an early conservative screen. | Valid compressed/20-page PDFs, escaped/compressed actions, attachments, decompressed operator budgets, stalled-worker termination, heap exhaustion/startup failure and admission recovery. Authenticated PDF upload/retry/download verifies the original hash/bytes; existing canvas previews still render. |
| Upload throttling | Atomic database counters enforce 20 attempts/account/minute and 120 attempts/deployment/minute before buffering/decoding, with Retry-After and fail-closed 503 on counter failure. No process-local counter fallback. | Two authenticated application processes compete for the final account/global slots; exactly one reaches validation. Actual counter permission failure yields 503 and no stored revision. |
| Invalid order query | Present empty, whitespace, malformed or duplicated order parameters return 400 rather than falling through to catalog/admin queue. An absent parameter still selects catalog/queue. | Authenticated GET cases, valid order and unchanged catalog checks. |
| Review queue priority | Both the 100-row selection and JSON aggregation sort pending first, then creation time descending and UUID ascending. | Rollback-isolated 103-row SQL fixture (including timestamp ties and limit boundary), plus authenticated queue ordering with real pending/rejected/awaiting states. |

Existing entitlement, renewal, licence, temporary-pass, immutable receipt,
learning-history and usage regressions still run. The correction migration
replaces only the queue ordering in the existing command body; it does not
rewrite orders, receipts, decisions, grants, accounts or history.

## Parser resource controls and limits

Each parse accepts at most 5 MiB, 20 pages, 50,000 content operators, 250,000 text
characters, 256 fields/annotations per collection and 20,000-point page extents.
Image decoding inside PDF.js is capped at 40 megapixels. Pages are parsed
sequentially without rendering, scripting, XFA, WebAssembly or remote resources.
Trusted package/font files are read locally. Worker diagnostics are discarded,
not forwarded into receipt logs or responses.

A parent timer terminates the worker after five seconds, including startup.
At most two parses run per application process; excess admission returns a
retryable 503 rather than building an unbounded queue. Each worker has a 96 MiB
old-generation V8 heap, 8 MiB young generation and 4 MiB stack budget. Worker
capacity is released after termination, including failure and timeout. Original
receipt bytes are copied for parsing, then hashed/stored without alteration.

These are meaningful format/resource controls, **not sanitization or malware
screening**. Worker threads are not a security sandbox. V8 heap limits do not
cover all native allocations, decoded buffers or total process RSS. Parsing
can identify known active structures without proving the absence of every PDF
feature, exploit, malicious attachment encoding or parser vulnerability.

## Mandatory production gates — OPEN

All of the following must be implemented and independently verified before any
production/commercial activation, in addition to R38/L01/L09/L10 and owner
approval. None may be replaced by a configuration flag asserting readiness.

1. **PDF sanitization/disarm and malware screening.** Introduce an approved,
   independently tested quarantine and screening policy using owner-controlled,
   self-hosted/offline tooling; no paid or external scanning service is introduced
   here. Fail closed on pending, failed or unavailable screening. If sanitized
   previews/downloads are needed, store a separate derived artifact linked to the
   original digest and screening verdict. Retain immutable original financial
   records and audit history; do not silently rewrite receipts or revoke existing
   purchased rights. New production receipt review/approval/download paths must
   enforce the approved verdict policy, including historical-file handling.
2. **Hard parser isolation.** Verify operating-system/process/container memory,
   CPU and wall-time limits, restricted filesystem access and no network or
   production credentials available to parsing. Test decompression/image/font
   bombs and native-memory exhaustion with no impact on the API or other users.
   The current worker heap/admission controls alone do not satisfy this gate.
3. **Reliable shared abuse/resource limits.** Retain atomic shared account and
   global counters with fail-closed behavior across replicas and restarts.
   Independently validate burst/concurrency admission, byte/day budgets and
   infrastructure ingress limits under load; add shared leases/bounded admission
   where needed. Verify database availability, counter cleanup/monitoring and
   operational alerts. Process-local limits may supplement shared controls but
   must never be the sole production enforcement mechanism.

The existing synthetic-only/hosted-environment gates remain closed. This document
records required future work and does not authorize deployment, production access,
scanning-service installation, spending or real transactions.

Local security advisors were run after the additive migration. They reported the
existing restricted `public.public_profiles` projection (definer-view advisory)
and invoker `public.doc_patch` search-path advisory; these objects and their
accepted authorization tests are unchanged. The queue function retains its empty
search path and service-only execution. This focused correction does not recast
those baseline advisories as new checkout findings or independent acceptance.
