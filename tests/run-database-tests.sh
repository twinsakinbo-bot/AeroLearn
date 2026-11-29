#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

# No host ports or production credentials. Everything is removed on exit.
test_container="aerolearn-db-test-$$"
trap 'docker rm -f -v "$test_container" >/dev/null 2>&1 || true' EXIT
docker run --rm -d --name "$test_container" -e POSTGRES_PASSWORD=local-test-only postgres:17-alpine >/dev/null
for attempt in {1..30}; do
  if docker exec "$test_container" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; then break; fi
  sleep 1
done
docker exec "$test_container" pg_isready -h 127.0.0.1 -U postgres

run_sql() {
  echo "Checking $1"
  docker exec -i "$test_container" psql -X -q -U postgres -v ON_ERROR_STOP=1 < "$1"
}
docker cp tests/fixtures/licensing-fixture.sql "$test_container:/tmp/aerolearn-licensing-fixture.sql"
docker cp tests/fixtures/ai-cost-fixture.sql "$test_container:/tmp/aerolearn-ai-cost-fixture.sql"
docker cp tests/fixtures/retail-fixture.sql "$test_container:/tmp/aerolearn-retail-fixture.sql"
docker cp tests/fixtures/campaign-fixture.sql "$test_container:/tmp/aerolearn-campaign-fixture.sql"
run_sql tests/fixtures/supabase-bootstrap.sql
for migration in supabase/migrations/*.sql; do run_sql "$migration"; done
for test_file in tests/security-policies.sql tests/security-access.sql tests/payment-approval.sql tests/licence-redemption.sql tests/shared-rate-limit.sql tests/institutional-security.sql tests/mock-exam-sessions.sql tests/targeted-hardening.sql tests/profile-integrity.sql tests/institutional-licensing.sql tests/institutional-payment-integrity.sql tests/teacher-report-security.sql tests/teacher-report-reconciliation.sql tests/ai-cost-security.sql tests/provider-integrity.sql tests/school-demo-security.sql tests/retail-entitlements.sql; do
  run_sql "$test_file"
done
run_sql tests/retail-entitlement-provenance.sql
run_sql tests/trust-pass-grants.sql
run_sql tests/checkout-lifecycle.sql
run_sql tests/checkout-review-corrections.sql
run_sql tests/campaign-lifecycle.sql
bash tests/institutional-concurrency.sh "$test_container"
bash tests/invitation-rate-concurrency.sh "$test_container"
node tests/profile-concurrency.mjs "$test_container"
node tests/licensing-concurrency.mjs "$test_container"
node tests/teacher-concurrency.mjs "$test_container"
node tests/ai-cost-concurrency.mjs "$test_container"
node tests/school-demo-concurrency.mjs "$test_container"
node tests/retail-concurrency.mjs "$test_container"
node tests/campaign-concurrency.mjs "$test_container"
node tests/payment-reference-upgrade.mjs "$test_container"
echo "Database migration and access checks passed."
