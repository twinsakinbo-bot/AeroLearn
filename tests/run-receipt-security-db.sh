#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
test_container="aerolearn-receipt-db-$$"
trap 'docker rm -f -v "$test_container" >/dev/null 2>&1 || true' EXIT
docker run --rm -d --name "$test_container" -e POSTGRES_PASSWORD=local-synthetic-only postgres:17-alpine >/dev/null
for attempt in {1..30}; do
 # The image's temporary initialization server accepts Unix sockets only.
 # Wait for the final TCP listener, not that soon-to-be-stopped server.
 if docker exec "$test_container" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; then break; fi
 sleep 1
done
# Fail before applying any SQL if the bounded startup wait was exhausted.
docker exec "$test_container" pg_isready -h 127.0.0.1 -U postgres
run_sql() { docker exec -i "$test_container" psql -X -q -U postgres -v ON_ERROR_STOP=1 < "$1"; }
run_sql tests/fixtures/supabase-bootstrap.sql
for migration in supabase/migrations/*.sql; do run_sql "$migration"; done
docker cp tests/fixtures/licensing-fixture.sql "$test_container:/tmp/aerolearn-licensing-fixture.sql"
docker cp tests/fixtures/retail-fixture.sql "$test_container:/tmp/aerolearn-retail-fixture.sql"
if [[ "${1:-}" != "--migrations-only" ]]; then
 # Existing financial regressions, with their assertions unchanged.
 run_sql tests/payment-approval.sql
 run_sql tests/licence-redemption.sql
 run_sql tests/checkout-lifecycle.sql
 run_sql tests/checkout-review-corrections.sql
 run_sql tests/receipt-security.sql
 node tests/receipt-security-concurrency.mjs "$test_container"
fi
