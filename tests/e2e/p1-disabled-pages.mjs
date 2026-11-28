/** Actual browser rendering, not a search for streamed RSC error metadata.
 * Loopback spy only; no Supabase, account, provider or delivery credentials.
 * Also runs unchanged against 52e4dcc for the recorded negative control.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "@playwright/test";

const dev = process.argv.includes("--dev");
const stage = process.env.P1_GATE_EVIDENCE_STAGE || "after";
const port = process.env.P1_GATE_PORT || "4331";
assert.ok(["4331", "4332"].includes(port));
assert.ok(["before", "after"].includes(stage));
assert.ok(!existsSync("supabase/.temp/project-ref"));
const evidence = `docs/evidence/schools/gates/${stage}`;
mkdirSync(evidence, { recursive: true });
const backendCalls = [],
  apiObservations = [],
  failures = [],
  observations = [];
const spy = createServer((req, res) => {
  backendCalls.push({ method: req.method, path: req.url });
  res.writeHead(503, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: "SYNTHETIC_BACKEND_MUST_NOT_BE_READ" }));
});
await new Promise((resolve) => spy.listen(0, "127.0.0.1", resolve));
const backend = `http://127.0.0.1:${spy.address().port}`;
const origin = `http://127.0.0.1:${port}`;
const cases = [
  ["preview-absent", {}],
  ["mode-absent", { SCHOOL_PARTNERSHIP_PREVIEW_ENABLED: "true" }],
  [
    "live-mode",
    { SCHOOL_PARTNERSHIP_PREVIEW_ENABLED: "true", SCHOOL_DEMO_MODE: "live" },
  ],
  [
    "production-marker",
    {
      SCHOOL_PARTNERSHIP_PREVIEW_ENABLED: "true",
      SCHOOL_DEMO_MODE: "dry-run",
      VERCEL_ENV: "production",
    },
  ],
];
let app,
  browser,
  logs = "";
async function stop() {
  if (!app || app.exitCode !== null || app.signalCode !== null) return;
  const stopped = new Promise((resolve) => app.once("exit", resolve));
  app.kill("SIGTERM");
  await stopped;
  app = undefined;
}
async function check(label, run) {
  try {
    await run();
  } catch (error) {
    failures.push({ label, message: error.message });
  }
}
try {
  browser = await chromium.launch();
  for (const [label, flags] of cases) {
    await stop();
    app = spawn(
      process.execPath,
      [
        "node_modules/next/dist/bin/next",
        dev ? "dev" : "start",
        "--hostname",
        "127.0.0.1",
        "--port",
        port,
      ],
      {
        // Deliberate allowlist: parent environment cannot enable other services/flags.
        env: {
          PATH: process.env.PATH,
          HOME: process.env.HOME,
          NEXT_TELEMETRY_DISABLED: "1",
          NEXT_PUBLIC_SITE_URL: origin,
          NEXT_PUBLIC_SUPABASE_URL: backend,
          NEXT_PUBLIC_SUPABASE_ANON_KEY: "synthetic-only",
          SUPABASE_SERVICE_ROLE_KEY: "synthetic-only",
          INSTITUTIONAL_MVP_ENABLED: "true",
          SCHOOL_DEMO_HASH_KEY: "synthetic-closed-gate-key-no-credentials",
          ...flags,
        },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    for (const stream of [app.stdout, app.stderr])
      stream.on("data", (value) => {
        logs = (logs + value).slice(-8000);
      });
    let ready = false;
    for (let n = 0; n < 120; n++) {
      if (app.exitCode !== null) throw Error(logs);
      try {
        if (
          (
            await fetch(origin + "/robots.txt", {
              signal: AbortSignal.timeout(3000),
            })
          ).status < 500
        ) {
          ready = true;
          break;
        }
      } catch {}
      await delay(250);
    }
    assert.ok(ready, logs);
    for (const [path, method] of [
      ["/api/schools/demo-requests", "POST"],
      ["/api/institutional/demo-requests", "GET"],
      ["/api/institutional/demo-requests", "DELETE"],
    ]) {
      await check(`${label} ${method} ${path}`, async () => {
        const response = await fetch(origin + path, {
          method,
          headers: {
            Origin: origin,
            Authorization: "Bearer synthetic",
            "Content-Type": "application/json",
          },
          ...(method === "GET"
            ? {}
            : {
                body: JSON.stringify(
                  method === "POST"
                    ? {
                        request_id: "cd100000-0000-4000-8000-000000000001",
                        school: "Synthetic Closed Gate School",
                        role: "teacher",
                        email: "staff@school.example.invalid",
                        preferred_time: "",
                        adult_staff: true,
                        website: "",
                      }
                    : { id: "cd100000-0000-4000-8000-000000000001" },
                ),
              }),
        });
        apiObservations.push({
          case: label,
          path,
          method,
          status: response.status,
        });
        assert.equal(response.status, 404);
      });
    }
    // JS-off proves server rendering independently of hydration. A cached session
    // probes whether a disabled route accidentally mounts account/auth machinery.
    for (const mode of ["anonymous", "no-javascript", "cached-session"]) {
      for (const width of [360, 1280]) {
        const context = await browser.newContext({
          viewport: { width, height: 900 },
          javaScriptEnabled: mode !== "no-javascript",
          // Use the real production PWA, not a mocked registration result.
          serviceWorkers: "allow",
        });
        if (mode === "cached-session") {
          const payload = {
            sub: "cd000000-0000-4000-8000-000000000001",
            role: "authenticated",
            exp: Math.floor(Date.now() / 1000) + 3600,
          };
          const token =
            Buffer.from('{"alg":"HS256","typ":"JWT"}').toString("base64url") +
            "." +
            Buffer.from(JSON.stringify(payload)).toString("base64url") +
            ".synthetic-not-a-valid-signature";
          const session = {
            access_token: token,
            refresh_token: "synthetic-no-valid-credentials",
            expires_at: payload.exp,
            expires_in: 3600,
            token_type: "bearer",
            user: {
              id: payload.sub,
              aud: "authenticated",
              email: "synthetic-gate@example.invalid",
              app_metadata: {},
              user_metadata: {},
            },
          };
          await context.addCookies([
            {
              name: "sb-127-auth-token",
              value:
                "base64-" +
                Buffer.from(JSON.stringify(session)).toString("base64url"),
              domain: "127.0.0.1",
              path: "/",
            },
          ]);
        }
        const browserBackend = [],
          external = [],
          errors = [];
        // Observe requests even when a native service worker handles them.
        context.on("request", (request) => {
          const url = new URL(request.url());
          if (
            url.origin === backend ||
            [
              "/api/schools/demo-requests",
              "/api/institutional/demo-requests",
            ].includes(url.pathname)
          )
            browserBackend.push(url.pathname);
          if (url.protocol.startsWith("http") && url.origin !== origin) {
            external.push(
              url.origin === backend
                ? "loopback-backend"
                : "unexpected-external",
            );
          }
        });
        await context.route("**/*", (route) => {
          const url = new URL(route.request().url());
          if (url.protocol.startsWith("http") && url.origin !== origin)
            return route.abort();
          return route.continue();
        });
        try {
          for (const [name, path] of [
            ["public", "/schools"],
            ["private", "/app/institutional/partnership"],
          ]) {
            const page = await context.newPage();
            page.on("pageerror", (error) => errors.push(error.message));
            const response = await page.goto(origin + path, {
              waitUntil: "load",
              timeout: 60000,
            });
            const html = await response.text();
            const dom = await page.evaluate(() => {
              const visible = (e) =>
                !!(
                  e.offsetWidth ||
                  e.offsetHeight ||
                  e.getClientRects().length
                );
              const list = (selector) =>
                [...document.querySelectorAll(selector)].filter(visible);
              return {
                text: document.body.innerText.trim(),
                headings: list("h1,h2,[role=heading]")
                  .map((e) => e.innerText.trim())
                  .filter(Boolean),
                forms: list("form").length,
                p1: list(
                  '#schools-heading,#demonstration,.schools-page,form[aria-label="Staff demonstration request"]',
                ).length,
                controls: list(
                  "button,input,select,textarea,[role=button]",
                ).map((e) => e.innerText || e.getAttribute("aria-label") || ""),
                overflow: document.documentElement.scrollWidth > innerWidth,
              };
            });
            const record = {
              case: label,
              mode,
              width,
              path,
              status: response.status(),
              marker: /NEXT_HTTP_ERROR_FALLBACK;404/.test(html),
              pathname: new URL(page.url()).pathname,
              ...dom,
            };
            observations.push(record);
            // Cosmetic Next developer chrome only, never application content.
            if (mode !== "no-javascript")
              await page.addStyleTag({
                content: "nextjs-portal {display:none!important}",
              });
            if (mode === "anonymous")
              await page.screenshot({
                path: `${evidence}/${label}-${name}-${width}.png`,
                fullPage: true,
              });
            await check(`${label} ${mode} ${width} ${name}`, async () => {
              assert.equal(
                record.pathname,
                path,
                "disabled route must not redirect to login/onboarding",
              );
              assert.ok(
                dom.text.length > 0 &&
                  !/application error|internal server error|client.side exception|failed to load/i.test(
                    dom.text,
                  ),
                "visible content must not be empty or a crash",
              );
              assert.match(
                dom.text,
                /\b404\b|not found|could not be found|unavailable|does not exist|page.*missing/i,
                "an internal 404 marker is not visible closure",
              );
              assert.ok(
                dom.headings.length > 0,
                "an accessible visible heading is required",
              );
              assert.equal(dom.forms, 0);
              assert.equal(dom.p1, 0);
              assert.equal(dom.overflow, false);
              assert.doesNotMatch(
                dom.text,
                /Exam revision for Nigerian secondary schools|Staff demonstration request|Refresh private queue|review demonstration requests|preview request saved|SYNTHETIC_BACKEND_MUST_NOT_BE_READ/,
              );
              assert.ok(
                !dom.controls.some((value) =>
                  /private queue|request (a staff )?demonstration|delete test request/i.test(
                    value,
                  ),
                ),
              );
              // Exercise a real paint/layout turn, then reload: no hydration redirect
              // or hidden auth/profile fallback may replace the server closure.
              if (mode !== "no-javascript") {
                await page.evaluate(
                  () =>
                    new Promise((resolve) =>
                      requestAnimationFrame(() =>
                        requestAnimationFrame(resolve),
                      ),
                    ),
                );
                assert.equal(new URL(page.url()).pathname, path);
                await page.reload({ waitUntil: "load" });
                assert.match(
                  await page.locator("body").innerText(),
                  /\b404\b|not found|could not be found|unavailable|does not exist|page.*missing/i,
                );
              }
            });
            await page.close();
          }
        } finally {
          await context.close();
        }
        await check(`${label} ${mode} ${width} browser isolation`, async () => {
          assert.deepEqual(browserBackend, []);
          assert.deepEqual(external, []);
          assert.deepEqual(errors, []);
        });
      }
    }
    console.log(
      `P1 gate observed ${label}: ${observations.filter((r) => r.case === label).length} browser states.`,
    );
  }
  await check("zero configured backend calls", async () =>
    assert.deepEqual(backendCalls, []),
  );
} finally {
  await browser?.close();
  await stop();
  await new Promise((resolve) => spy.close(resolve));
  writeFileSync(
    `${evidence}/observed.json`,
    JSON.stringify(
      {
        mode: dev ? "development" : "production-build",
        origin,
        observations,
        apiObservations,
        backendCalls,
        failures,
      },
      null,
      2,
    ) + "\n",
  );
}
assert.equal(failures.length, 0, JSON.stringify(failures));
console.log(
  `PASS: four S01 configurations; ${observations.length} visible browser states across 360px/1280px, JS-on/off and synthetic cached-session modes; reload stable; no P1 UI, private data, backend calls or external requests. S01 assertions unchanged.`,
);
