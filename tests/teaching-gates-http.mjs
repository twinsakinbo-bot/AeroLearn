/** Production-mode gate checks. A local spy must receive no backend requests. */
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
const calls = [];
let app,
  logs = "";
const backend = http.createServer((req, res) => {
  calls.push(req.url);
  res.statusCode = 500;
  res.end("{}");
});
await new Promise((r) => backend.listen(0, "127.0.0.1", r));
try {
  for (const [master, reports] of [
    ["false", "true"],
    ["true", "false"],
  ]) {
    app = spawn(
      process.execPath,
      [
        "node_modules/next/dist/bin/next",
        "start",
        "--hostname",
        "127.0.0.1",
        "--port",
        "4327",
      ],
      {
        stdio: ["ignore", "pipe", "pipe"],
        env: {
          ...process.env,
          INSTITUTIONAL_MVP_ENABLED: master,
          INSTITUTIONAL_REPORTS_ENABLED: reports,
          INSTITUTIONAL_LICENSING_ENABLED: "true",
          NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${backend.address().port}`,
          NEXT_PUBLIC_SUPABASE_ANON_KEY: "synthetic-only",
          SUPABASE_SERVICE_ROLE_KEY: "synthetic-only",
          RESEND_API_KEY: "",
          COARENA_API_KEY: "",
          AETHER_API_KEY: "",
        },
      },
    );
    for (const stream of [app.stdout, app.stderr])
      stream.on("data", (x) => (logs = (logs + x).slice(-4000)));
    let ready = false;
    for (let i = 0; i < 80; i++) {
      if (app.exitCode !== null) throw Error(logs);
      try {
        if ((await fetch("http://127.0.0.1:4327")).ok) {
          ready = true;
          break;
        }
      } catch {}
      await delay(250);
    }
    assert.ok(ready);
    for (const method of ["GET", "POST"]) {
      const response = await fetch(
        "http://127.0.0.1:4327/api/institutional/teaching",
        {
          method,
          headers: { Authorization: "Bearer synthetic-token" },
          ...(method === "POST" ? { body: "{}" } : {}),
        },
      );
      assert.equal(response.status, 404);
    }
    for (const path of ["teacher", "activities"]) {
      const response = await fetch(
        "http://127.0.0.1:4327/app/institutional/" + path,
      );
      assert.ok([200, 404].includes(response.status));
      const html = await response.text();
      assert.match(
        html,
        /NEXT_HTTP_ERROR_FALLBACK;404|This page could not be found/,
      );
      assert.doesNotMatch(
        html,
        /<h1[^>]*>(Cohort progress|My assigned activities)<\/h1>/,
      );
    }
    app.kill("SIGTERM");
    await new Promise((r) => app.once("exit", r));
    app = undefined;
  }
  assert.deepEqual(calls, []);
  console.log(
    "Eight production-mode teaching gates passed: each switch disables API and pages without backend calls; streamed notFound semantics checked.",
  );
} finally {
  if (app && app.exitCode === null) {
    app.kill("SIGTERM");
    await new Promise((r) => app.once("exit", r));
  }
  backend.closeAllConnections();
  await new Promise((r) => backend.close(r));
}
