/** Actual production build, local backend spy. No staging/production service. */
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
const calls = [];
const backend = http.createServer((req, res) => {
  calls.push(req.url);
  res.statusCode = 500;
  res.end("{}");
});
await new Promise((resolve) => backend.listen(0, "127.0.0.1", resolve));
const base = "http://127.0.0.1:4330";
let app,
  logs = "";
try {
  for (const env of [
    {
      SCHOOL_PARTNERSHIP_PREVIEW_ENABLED: "false",
      SCHOOL_DEMO_MODE: "dry-run",
      VERCEL_ENV: "preview",
    },
    {
      SCHOOL_PARTNERSHIP_PREVIEW_ENABLED: "true",
      SCHOOL_DEMO_MODE: "",
      VERCEL_ENV: "preview",
    },
    {
      SCHOOL_PARTNERSHIP_PREVIEW_ENABLED: "true",
      SCHOOL_DEMO_MODE: "live",
      VERCEL_ENV: "preview",
    },
    {
      SCHOOL_PARTNERSHIP_PREVIEW_ENABLED: "true",
      SCHOOL_DEMO_MODE: "dry-run",
      VERCEL_ENV: "production",
    },
  ]) {
    app = spawn(
      process.execPath,
      [
        "node_modules/next/dist/bin/next",
        "start",
        "--hostname",
        "127.0.0.1",
        "--port",
        "4330",
      ],
      {
        stdio: ["ignore", "pipe", "pipe"],
        env: {
          ...process.env,
          ...env,
          INSTITUTIONAL_MVP_ENABLED: "true",
          SCHOOL_DEMO_HASH_KEY: "synthetic-closed-gate-test-secret-12345",
          NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${backend.address().port}`,
          NEXT_PUBLIC_SUPABASE_ANON_KEY: "synthetic",
          SUPABASE_SERVICE_ROLE_KEY: "synthetic",
          RESEND_API_KEY: "",
          COARENA_API_KEY: "",
          AETHER_API_KEY: "",
        },
      },
    );
    for (const stream of [app.stdout, app.stderr])
      stream.on("data", (x) => (logs = (logs + x).slice(-4000)));
    let ready = false;
    for (let n = 0; n < 100; n++) {
      if (app.exitCode !== null) throw Error(logs);
      try {
        if ((await fetch(base)).ok) {
          ready = true;
          break;
        }
      } catch {}
      await delay(200);
    }
    assert.ok(ready, logs);
    for (const [path, method] of [
      ["/api/schools/demo-requests", "POST"],
      ["/api/institutional/demo-requests", "GET"],
      ["/api/institutional/demo-requests", "DELETE"],
    ]) {
      const r = await fetch(base + path, {
        method,
        headers: {
          Origin: base,
          Authorization: "Bearer synthetic",
          "Content-Type": "application/json",
        },
        ...(method === "GET" ? {} : { body: "{}" }),
      });
      assert.equal(r.status, 404);
    }
    for (const path of ["/schools", "/app/institutional/partnership"]) {
      const r = await fetch(base + path),
        html = await r.text();
      assert.ok([200, 404].includes(r.status));
      assert.match(
        html,
        /<h1[^>]*id="unavailable-heading"[^>]*>Page unavailable<\/h1>/,
      );
      assert.doesNotMatch(
        html,
        /<h1[^>]*>Exam revision for Nigerian secondary schools/,
      );
    }
    app.kill("SIGTERM");
    await new Promise((resolve) => app.once("exit", resolve));
    app = null;
  }
  assert.deepEqual(
    calls,
    [],
    "closed gates must never contact the configured backend",
  );
  console.log(
    "Four production-build partnership gates passed: preview off, missing mode, forbidden live mode and production-host override. Public/private routes and pages disabled; zero backend or external delivery calls.",
  );
} finally {
  app?.kill("SIGTERM");
  await new Promise((resolve) => backend.close(resolve));
}
