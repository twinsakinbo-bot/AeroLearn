import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

// Simulate postgres:17-alpine's socket-only initialization, shutdown, then
// final TCP startup. No database, real container or account is touched here.
function runStartup(mode: "eventual" | "never") {
  const dir = mkdtempSync(join(tmpdir(), "receipt-db-startup-"));
  try {
    writeFileSync(join(dir, "docker"), `#!/usr/bin/env bash
set -eu
case "$1" in
  run) echo synthetic-container ;;
  rm) echo cleanup >> "$STARTUP_DIR/events" ;;
  cp) : ;;
  exec)
    if [[ " $* " == *" pg_isready "* ]]; then
      # A socket-only probe would incorrectly accept the temporary server.
      if [[ " $* " != *" -h 127.0.0.1 "* ]]; then exit 0; fi
      count=$(cat "$STARTUP_DIR/count" 2>/dev/null || echo 0)
      count=$((count + 1)); echo "$count" > "$STARTUP_DIR/count"
      if [[ "$STARTUP_MODE" == never || "$count" -lt 3 ]]; then exit 1; fi
      touch "$STARTUP_DIR/final-ready"
    elif [[ " $* " == *" psql "* ]]; then
      echo sql >> "$STARTUP_DIR/events"
      test -f "$STARTUP_DIR/final-ready" || exit 89
      cat >/dev/null
    else
      exit 90
    fi ;;
  *) exit 91 ;;
esac
`, { mode: 0o755 });
    // Advance the simulated clock without a thirty-second failure test.
    writeFileSync(join(dir, "sleep"), "#!/usr/bin/env bash\nexit 0\n", { mode: 0o755 });
    const result = spawnSync("bash", [resolve("tests/run-receipt-security-db.sh"), "--migrations-only"], {
      env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, STARTUP_DIR: dir, STARTUP_MODE: mode },
      encoding: "utf8",
      timeout: 10_000,
    });
    assert.ifError(result.error);
    return { status: result.status, events: readFileSync(join(dir, "events"), "utf8").trim().split("\n") };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("receipt DB waits past temporary socket readiness before applying migrations", () => {
  const result = runStartup("eventual");
  assert.equal(result.status, 0, "SQL must start only after the final server is ready");
  assert.ok(result.events.includes("sql"), "The migrations must actually be admitted");
  assert.equal(result.events.at(-1), "cleanup");
});

test("receipt DB startup timeout denies all SQL and cleans up its container", () => {
  const result = runStartup("never");
  assert.notEqual(result.status, 0);
  assert.deepEqual(result.events, ["cleanup"], "No SQL may run after startup failed");
});
