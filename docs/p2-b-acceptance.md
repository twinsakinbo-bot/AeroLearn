# P2-B candidate acceptance criteria

These are additional P2-B criteria. All existing acceptance criteria remain
unchanged. This candidate is **draft**, pending Dan's independent QA, OpenBot's
security review and explicit owner authorization. R38, L01, L09 and L10 remain
**OPEN** independent release gates, regardless of engineering regression results.

| ID | Required behavior | Engineering evidence |
|---|---|---|
| B01 | Exact integration baseline; separate feature/draft PR; new-branch deployment disabled before push; no main/integration mutation | Git refs, Vercel branch rule, draft PR |
| B02 | Checkout disabled by default, closed for hosted/non-synthetic environments; real Auth and separate protected payment operator allowlist | Unit gates, SQL permissions, authenticated default-off/role tests |
| B03 | Weekly800/7, Monthly2500/30, Term4000/90 recommended, Annual15000/365; free Basic; immutable server-priced/versioned order/payment snapshot and idempotent create | SQL and real catalog/tamper/config tests |
| B04 | Responsive authenticated checkout, sticky desktop summary, mobile without overflow, public-only detailed matrix, app cards and compact code redemption retained | Chromium 360/1280 light/dark screenshots; original P2-A tests |
| B05 | Existing bank-transfer method centrally managed, unique order reference, copyable details/instructions; synthetic-only test details | Synthetic receipt screenshots; immutable configuration assertions |
| B06 | Private account-bound PNG/JPEG/WebP/PDF ≤5MiB, server format/size validation, preview/remove/replace and actual upload progress | Unit decoders, real Storage/Auth/upload/browser tests |
| B07 | No unauthorized receipt downloads/signed URLs, cache/log disclosure, overwrite or deletion of original submitted bytes | Storage RLS, authenticated owner/admin/foreign and immutable object tests |
| B08 | Awaiting → uploaded → pending → approved/rejected; clear rejection explanation; append-only revision on resubmit; persistent status/history after refresh/sign-in | SQL and browser rejection/resubmission/persisted order evidence |
| B09 | Only authorized payment operator decides; exact verified amount/current revision required; immutable reviewer/audit; lost responses cannot duplicate grants | SQL state/audit tests and real administrator UI |
| B10 | Canonical bank reference cannot be recognized twice, including concurrent orders or institutional approval | Global SQL registry/trigger; existing institutional financial race suite; real concurrent checkout collision |
| B11 | Concurrent activation/renewal/enrollment/code operations serialize on canonical profile; durations stack; no partial grant on revocation | Deterministic authenticated profile barriers and exact expiry/audit assertions |
| B12 | Purchased/permanent/code/legacy pending rights, quotas, balances, inventory and saved learning retained; temporary passes distinguished; new checkout-enrolled Trust Pass blocked; outside-preview legacy behavior retained | Original regressions plus SQL and real paid/permanent/temporary/code/pending lifecycle |
| B13 | Green confirmed welcome, accurate purchased plan/expiry, Start learning, reduced-motion handling, once-only celebration; upload/URL cannot manufacture approval | Authenticated welcome claim and Chromium screens/revisit/reduced-motion tests |
| B14 | No gateway, OCR/AI/provider call, outreach, real transfer, commercial activation, P2-C, production/deployment/spending | Synthetic fixtures, default-off environment, loopback-only browser and operator review |
| B15 | Exact candidate SHA and all CI jobs green, with architecture/lifecycle/rollback docs and durable screenshots/results | PR CI checks and `docs/evidence/checkout/results.json` |

Engineering evidence is implementation regression coverage, not independent
acceptance and not proof of real bank settlement. Humans must verify payment
before any future authorized commercial activation.
