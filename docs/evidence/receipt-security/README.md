# P3-A1 local foundation evidence

Baseline: `c869f1df4854f4a823e9d3504e51d0d9fe54d80b`. Feature: `feat/p3-a1-receipt-security-foundations`.

The files below retain the original engineering evidence for candidate `25d20defb24a6fd967571c02be5cb3cfdb5ae9ee`. They do not establish database-stop-only delivery denial. See the [A1-10 correction and fresh evidence](stop-correction/README.md); the original independent failure is preserved there, and A1-07 remains partial.

**Local synthetic implementation verification only. No actual malware screening, sanitization, receipt rendering, production parser isolation or financial activation.** The watermarked output is a known fixed PNG fixture, not a processed original. Simulated verdicts cannot authorize payment decisions. No new infrastructure or paid service was provisioned.

| Evidence | Observed scope |
| --- | --- |
| `unit.txt` | 165/165 unit cases, including hosted/local gates, fixed-fixture decoding and bounded stream success/overflow/stall/continuous-drip deadlines. Existing cases unchanged. |
| `database.txt` | Every migration applied to fresh disposable PostgreSQL; unchanged payment approval, licence redemption, checkout lifecycle and checkout correction assertions; P3-A1 SQL permissions/immutability/version/expiry/rollback tests; **ten actual lock barriers** for final global bytes, final account bytes, uploading admission, queue capacity, reservation idempotency, final ingress bytes, body-read admission, one processing slot, expiry after an authorization wait and stopping a late verdict. |
| `static-checks.txt` | Typecheck and lint passed. |
| `build.txt` | Optimized Next build with explicit disposable local public configuration. No font or verification bypass. |
| `http.txt`, `results.json` | **Ten authenticated foundation groups** using real local GoTrue/JWT/PostgREST/Storage/Postgres/Next and Chromium. Exact byte/hash round trips, actual Storage overwrite denial with retained bytes, source-preview withholding, size/type admission, sticky protection, private RPC/Storage denials, labeled simulated derivatives, idempotent publication/upload retries including after submission/transport changes, separately bounded retry-body traffic, no decisions/grants and rollback. Zero external browser requests; zero page errors. |
| `quarantine-360.png` | Synthetic buyer selects opaque fixture; original is not decoded/displayed. |
| `buyer-360.png` | Explicit simulated state and fixture-only download; no real screening or payment decision. |
| `operator-1280.png` | Explicit simulated-only history; no payment decision form for protected orders. |

All three screenshots were visually inspected. Chromium emulation is not physical-device, assistive-technology, Windows or hosted acceptance. Source digests in `results.json` cover application/library/migration/config/dependency source; evidence is excluded to avoid self-reference. Exact final candidate verification is provided by PR CI.

Initial local harness attempts were corrected before the recorded successful run: the first browser build lacked compile-time public backend settings; the next isolated build needed the workspace's proxy/CA transport settings for the existing Google-font loader; an upload helper needed to retain Authorization while merging custom headers. None was counted as a passing run, and no application font/security check was disabled. Further boundary review added exact post-submission upload retry and continuously ready stream deadline regressions before final verification.

The managed workspace's BusyBox health probes sent loopback traffic through its proxy despite no-proxy settings. Only the ephemeral Auth/Storage containers' `wget` loopback health commands were adapted to make the actual HTTP health requests directly; both returned success and normal Docker health passed. Other proxy destinations/settings stayed intact. No health check or application assertion was skipped. This session-only runtime adaptation is not deployed code or processor isolation.

New suites do not invoke the previously declined independent R38/L01/L09/L10 checks. Existing engineering CI assertions remain intact and separate. No result promotes P2-B's ten partials or P2-C's eleven partials/C21 documentary. B15's three local disabled-route observations remain passed. **All seven production release gates remain OPEN.** Dan/OpenBot review and a fresh owner integration decision are required; main and integration are not modified by this feature.

See [architecture, 20 criteria, legacy inventory, recovery and limitations](../../p3-a1-receipt-security-foundations.md). Stop the disposable local Supabase backend with backup preserved after testing; immutable financial/security history is not disabled or erased for cleanup. No real receipt, bank channel, production account, campaign, spending, deployment, enrollment or outreach was used.
