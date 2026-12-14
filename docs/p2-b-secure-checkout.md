# P2-B secure checkout: implementation and operations

This candidate adds **unreleased synthetic bank-transfer checkout** on top of
integration `b26cfcbd52ca32d9b90c4181193ce347e87bbc7c`. Main and integration are
unchanged. The feature branch is `feat/p2-b-secure-checkout`; its Vercel Git
deployment is explicitly disabled before the first push. There is no gateway,
card charge, provider analysis, mail delivery, campaign manager or production
activation in this work.

**Independent release gates R38, L01, L09 and L10 remain OPEN.** Engineering
regressions do not replace Dan's QA, OpenBot's review or owner approval. Existing
P0/P1/P2-A acceptance criteria remain unchanged. See [P2-B criteria](p2-b-acceptance.md).

## Application and authorization

`/app/checkout` selects Weekly ₦800/7 days, Monthly ₦2,500/30 days, recommended
Term ₦4,000/90 days, or Annual ₦15,000/365 days. Basic stays free. Authenticated
orders have durable `/app/checkout/orders/<uuid>` URLs and a recent-order list.
The desktop summary is sticky alongside payment instructions/upload; mobile
uses one column. Semantic design tokens support light/dark modes. The detailed
comparison matrix stays public-only, while the app retains its pricing cards
and compact existing licence redemption.

Both pages and APIs require `checkoutPreviewEnabled`: existing synthetic retail
flags, `CHECKOUT_PREVIEW_ENABLED=true`, `CHECKOUT_PREVIEW_MODE=synthetic`, exact
loopback Supabase `http://127.0.0.1:59321`, and an HTTP loopback site URL. Any
Vercel environment closes the gate. Database `checkout_private.controls` starts
disabled. A participant also needs explicit checkout and retail enrollment,
synthetic `@example.invalid` Auth identity, and no incompatible school enrollment.
No accounts, operators, payment details or purchases are seeded by migration.

APIs verify real Supabase Auth via `requireUser`. Their service-only
`checkout_command` supplies that verified actor; direct anonymous/authenticated
RPC execution is revoked. Order access is restricted to its owner or a payment
operator. Review/configuration/queue access requires **both** protected profile
`role=admin` and a private enabled `payment_admins` row. Client profile metadata
cannot self-enroll or grant the role. Private tables have RLS, no browser grants
and no exposed schema. The admin screen is `/admin/payments`.

Client state lives under an identity-keyed subtree. Identity changes synchronously
abort/reset the old subtree; every asynchronous result verifies identity after
awaiting. A token refresh for the same UID preserves the screen. No private
receipt/order content is persisted in browser storage. APIs return private,
no-store responses varying by Authorization, and never return storage paths,
service credentials or bearer URLs.

## Catalog and payment configuration

The existing `retail_private.catalog` remains authoritative. Orders snapshot its
plan/name/days/amount/currency plus catalog version and the complete immutable
payment configuration. A configuration-row lock serializes version/config
changes with new snapshots. Altering a catalog or current bank record cannot
change an existing order. Clients submit a plan identifier, never a price.
Order references are unique `AL-<full UUID>` values; retries reuse the order UUID.

The retained bank-transfer channel has one legacy constant in
`lib/payment-method.ts` (existing approved values unchanged). New checkout uses
centrally managed, versioned database configuration with copy controls. For this
unreleased implementation, database constraints allow **only** a bank/account
name prefixed `Synthetic ` and account number `0000000000`. Releasing real
bank details requires separate reviewed authorization/configuration work. No
such configuration is included here. Synthetic details are used in all new
fixtures and screenshots; there is no instruction to transfer money in testing.

## Receipt storage and validation

The private `checkout-receipts` bucket has no browser policies. Authenticated raw
uploads pass through the server route with order ownership checks, bounded
stream reading, a 5 MiB limit and an allowlist of PNG, JPEG, WebP and PDF.
Images require full Sharp decoding, matching actual format, a single frame,
40-megapixel ceiling and a five-second decoding timeout. PDFs require a header,
EOF and maintained PDF.js structural/content parsing in a bounded worker: 20 pages,
50,000 operators, 250,000 text characters and a five-second parent deadline.
Decoded actions and embedded files are rejected; literal marker checks alone
never establish validity. Worker heap/admission limits bound parsing work, but
are not a complete OS memory/security sandbox. No OCR, external analysis or
receipt authenticity inference occurs. **Production requires independently
verified PDF sanitization/malware screening and hard resource isolation.** See
[review corrections and mandatory production gates](p2-b-review-corrections.md).

Original bytes are SHA-256 hashed, reserved under an account/order/revision UUID
path and uploaded with `upsert:false`. Ready revisions and their storage objects
cannot be overwritten/deleted. If Storage succeeds but the response is lost,
retry recovers only the same hash/size/MIME and revision. A ready current retry
is idempotent, including after submission; it cannot reset pending/approved
status or resurrect a rejected/older revision. Maximum 12 reserved revisions per
order, 20 new orders/day, and shared database upload limits (20/account/minute
and 120/deployment/minute) bound the preview. Counter failure returns 503; no
process-local fallback bypasses the shared limits. Shared byte/concurrency and
operational readiness remain mandatory production gates.

Selection supports local image/PDF preview, removal/replacement and real XHR
upload progress. PDF first-page pixels are rendered by a lazily loaded, pinned
PDF.js browser worker served from local static assets. Annotations and XFA are
disabled; document scripts/actions are never executed. Its task is destroyed
on replacement or identity change. No iframe/plugin or external PDF service is
used. The CI/runtime uses Node 22 (22.13 or newer). Removing an unsubmitted local selection sends no bytes. A
rejected submission creates a new revision, preserving the original bytes,
reviewer decision and explanation. Failed reservations are retained as reserved
history rather than silently deleting financial records. Server-validated
receipt downloads recheck account authorization and stream private no-store
attachments with `nosniff` and a sandbox CSP. There are no signed URLs in the UI.

## Lifecycle and atomic activation

```mermaid
stateDiagram-v2
    [*] --> awaiting_payment: authenticated server-priced order
    awaiting_payment --> receipt_submitted: validated private upload finalized
    receipt_submitted --> receipt_submitted: replacement adds a revision
    receipt_submitted --> pending_verification: owner submits current receipt
    pending_verification --> rejected: authorized rejection with explanation
    rejected --> receipt_submitted: new immutable receipt revision
    pending_verification --> approved: verified exact amount + unique transaction
    approved --> [*]: immutable purchased grant and audit
```

Receipt upload/submission never grants Pro. Review names the current pending
revision and a decision UUID. Exact decision retries return the recorded result;
changed replay payloads fail. Approval, bank-reference reservation, subscription
activation and append-only decision/event records commit in one transaction.
The student cannot supply approval status, duration, actor or price.

Locks follow checkout control → retail control → configuration (create only) →
canonical profiles in UUID order → order. Admin allowlist rows are held for
share during authorization-sensitive mutations. Enrollment changes use the
existing profile barrier; eligibility is re-read after obtaining it. Effective
time is sampled after locks, so blocked operations cannot use stale clock or
entitlement state. The order snapshot and approved result are immutable.

Every verified bank reference is normalized using the accepted ASCII/whitespace
rules and reserved in a global unique registry. The registry is seeded from
existing institutional approvals and a trigger reserves future institutional
references too. Concurrent duplicate orders/schools cannot recognize one bank
transaction twice. Legacy receipt records without a bank transaction reference
are **not** retroactively assigned invented references; their existing approval
workflow and history are retained. Those legacy approvals cannot be automatically
matched to a new bank reference; operator reconciliation remains necessary.

New purchases create immutable linked `checkout_preview` core grants, preserving
P2-A's 200-question/3-mock daily Pro preview allowances. Renewals stack from the
latest active grant. Existing legitimate finite purchased access remains
uncapped and extends from its expiry; permanent/lifetime rights are never
shortened or offered a redundant new order. Historical temporary Trust Passes
are preserved but do not count as purchased subscription time.

Licence redemption and existing pending-payment approval retain their accepted
implementations behind private compatibility wrappers. For enrolled synthetic
checkout customers only, the outer canonical profile lock ensures their new
finite purchased grant extends from active checkout time as well, updating the
licence audit expiry atomically. Other accounts keep their accepted decisions.
No quota, saved examination, balance, inventory or learning-history reset occurs.
Checkout participants cannot obtain a new automatic Trust Pass, even if retail
display/enrollment is later turned off; existing P2-A retail protections and
non-enrolled legacy behavior remain intact.

## Confirmed welcome

Only an authenticated server-approved order with current Pro access displays
the welcome heading; historical expired approvals show their payment record.
A separate locked owner-only `claim_welcome` checks approval, effective access
and expiry and marks a once-only claim. Neither upload nor success URL parameters
can trigger it. Green check/confetti animations run only for that claim and are
suppressed for reduced-motion users. Refresh and other devices cannot replay
the celebration. A lost welcome response can omit animation, but cannot cause
repeat grant/celebration.

## Verification and rollback

`npm test` adds complete image/PDF and gate regressions. `bash tests/run-database-tests.sh`
keeps every old migration/security/concurrency test and adds rollback-isolated
`checkout-lifecycle.sql`. `npm run test:checkout:e2e` runs real local GoTrue,
PostgREST, private Storage, optimized Next and Chromium, with fresh synthetic
actors and synthetic bank receipts. It asserts authorization, immutable snapshots,
rejection/resubmission/approval/renewal, reference collisions, profile lock races,
legacy paid/permanent/temporary/code behavior, welcome gating, review UI and
responsive light/dark screenshots. Browser network is limited to loopback;
application environment does not inherit provider credentials. CI runs this
**after** all original retail integration tests so original fixture assertions
remain intact. Evidence lives in `docs/evidence/checkout`; CI artifacts preserve
results from the exact candidate.

To disable the candidate in an authorized test environment, set the server
checkout flag false and/or set `checkout_private.controls.enabled=false`.
Do not drop schemas/tables, delete receipts, remove linked grants, cancel saved
orders or rewrite customer profiles. Existing history and purchased access must
remain. Roll back UI/API exposure with the gates; any code rollback must retain
this additive schema and entitlement compatibility until a separately reviewed
data-preserving migration exists. Configuration and bank-reference history are
append-only. No rollback/deployment to production is authorized by this PR.
