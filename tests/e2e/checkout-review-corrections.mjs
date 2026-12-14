/** Additional authenticated regressions; the original 22 groups remain intact. */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { syntheticPdf } from "../fixtures/checkout-pdf.mjs";

export async function verifyCheckoutReviewCorrections({
  base,
  env,
  pool,
  actors,
  actor,
  request,
  create,
  pending,
  review,
  upload,
  order,
  context,
  check,
}) {
  assert.equal(base, "http://127.0.0.1:4336");
  const evidence = "docs/evidence/checkout/corrections",
    checks = [];
  mkdirSync(evidence, { recursive: true });
  const verify = async (name, run) => {
    await check(name, run);
    checks.push(name);
  };
  const q = (sql, args) => pool.query(sql, args);
  for (const name of [
    "reviewCopy",
    "reviewPdf",
    "reviewQueue",
    "reviewRate",
    "reviewGlobalA",
    "reviewGlobalB",
  ])
    await actor(name);
  await verify(
    "review correction: empty, blank and duplicate order queries reject instead of selecting catalog/queue",
    async () => {
      const o = await create("reviewPdf");
      for (const query of [
        "?order",
        "?order=",
        "?order=%20",
        "?order=&admin=true",
        `?order=${o.id}&order=`,
      ])
        assert.equal(
          (await request("reviewPdf", "/api/checkout" + query)).status,
          400,
        );
      assert.equal((await order("reviewPdf", o.id)).id, o.id);
      assert.equal((await request("reviewPdf")).body.plans.length, 4);
    },
  );
  await verify(
    "review correction: copy success, denial and missing API are visible/live-announced with keyboard manual copying",
    async () => {
      const o = await create("reviewCopy"),
        c = await context("reviewCopy", 360, "dark"),
        p = await c.newPage();
      try {
        await p.addInitScript(() => {
          window.__copyTest = { mode: "success", writes: [], announcements: 0 };
          Object.defineProperty(navigator, "clipboard", {
            configurable: true,
            get: () =>
              window.__copyTest.mode === "unavailable"
                ? undefined
                : {
                    writeText: async (value) => {
                      if (window.__copyTest.mode === "denied")
                        throw Error("NotAllowedError");
                      window.__copyTest.writes.push(value);
                    },
                  },
          });
        });
        await p.goto(`${base}/app/checkout/orders/${o.id}`);
        for (const label of [
          "Bank",
          "Account name",
          "Account number",
          "Exact amount",
          "Order reference",
        ]) {
          await p
            .getByRole("button", {
              name: `Copy ${label.toLowerCase()}`,
              exact: true,
            })
            .click();
          await p.getByText(`${label} copied.`, { exact: true }).waitFor();
          assert.ok(
            await p.getByText(`${label} copied.`, { exact: true }).isVisible(),
          );
        }
        const button = p.getByRole("button", {
          name: "Copy account number",
          exact: true,
        });
        const id = await button.getAttribute("aria-describedby"),
          live = p.locator(`[id="${id}"]`);
        assert.equal(await live.getAttribute("role"), "status");
        assert.equal(await live.getAttribute("aria-live"), "polite");
        assert.equal(await live.getAttribute("aria-atomic"), "true");
        await p.evaluate(
          (id) =>
            new MutationObserver((records) => {
              if (records.some((r) => r.addedNodes.length))
                window.__copyTest.announcements++;
            }).observe(document.getElementById(id), {
              childList: true,
              subtree: true,
            }),
          id,
        );
        await button.click();
        await p.waitForFunction(() => window.__copyTest.announcements > 0);
        assert.ok(
          (await p.evaluate(() => window.__copyTest.writes)).includes(
            "0000000000",
          ),
        );
        await live.screenshot({ path: `${evidence}/clipboard-success.png` });
        for (const mode of ["denied", "unavailable"]) {
          await p.evaluate((mode) => {
            window.__copyTest.mode = mode;
          }, mode);
          await button.click();
          const field = p.getByRole("textbox", {
            name: "Account number for manual copying",
            exact: true,
          });
          await field.waitFor();
          assert.ok(await live.isVisible());
          assert.match(
            await live.innerText(),
            mode === "denied"
              ? /Copy failed/
              : /Automatic copying is unavailable/,
          );
          assert.match(await live.innerText(), /Ctrl\+C \(Command\+C on Mac\)/);
          assert.equal(await field.inputValue(), "0000000000");
          assert.notEqual(await field.getAttribute("readonly"), null);
          await field.focus();
          assert.deepEqual(
            await field.evaluate((e) => [e.selectionStart, e.selectionEnd]),
            [0, 10],
          );
          assert.equal(
            await p.evaluate(
              () => document.documentElement.scrollWidth > innerWidth,
            ),
            false,
          );
          await field
            .locator("../..")
            .screenshot({ path: `${evidence}/clipboard-${mode}.png` });
        }
      } finally {
        await c.close();
      }
    },
  );
  await verify(
    "review correction: parsed compressed PDF actions/files/complexity rejected; valid original bytes remain immutable",
    async () => {
      const traced = JSON.parse(
        readFileSync(
          ".next/server/app/api/checkout/orders/[id]/receipt/route.js.nft.json",
          "utf8",
        ),
      ).files;
      for (const file of [
        "lib/checkout/pdf-validation-worker.mjs",
        "pdfjs-dist/legacy/build/pdf.mjs",
        "pdfjs-dist/legacy/build/pdf.worker.mjs",
      ])
        assert.ok(
          traced.some((f) => f.replaceAll("\\", "/").endsWith(file)),
          `Parser runtime must be traced: ${file}`,
        );
      const o = await create("reviewPdf");
      for (const bytes of [
        syntheticPdf({ script: true }),
        syntheticPdf({ attachment: true }),
        syntheticPdf({ content: "q\nQ\n".repeat(30000) }),
      ])
        assert.equal(
          (await upload("reviewPdf", o.id, bytes, "application/pdf")).status,
          400,
        );
      assert.equal((await order("reviewPdf", o.id)).receipts.length, 0);
      const original = syntheticPdf(),
        id = randomUUID();
      const first = await upload(
        "reviewPdf",
        o.id,
        original,
        "application/pdf",
        id,
      );
      assert.equal(first.status, 200, JSON.stringify(first.body));
      assert.equal(
        (await upload("reviewPdf", o.id, original, "application/pdf", id))
          .status,
        200,
      );
      assert.equal((await order("reviewPdf", o.id)).receipts.length, 1);
      const response = await fetch(
        `${base}/api/checkout/orders/${o.id}/receipt?revision=${id}`,
        {
          headers: {
            Authorization: `Bearer ${actors.reviewPdf.session.access_token}`,
          },
        },
      );
      assert.equal(response.status, 200);
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), original);
      assert.equal(
        first.body.receipts[0].sha256,
        createHash("sha256").update(original).digest("hex"),
      );
    },
  );
  await verify(
    "review correction: authenticated review queue retains pending-first/newest-first priority",
    async () => {
      const oldPending = await pending(
        "reviewQueue",
        (await create("reviewQueue")).id,
      );
      const rejected = await pending(
        "reviewQueue",
        (await create("reviewQueue")).id,
      );
      assert.equal((await review(rejected, "reject")).status, 200);
      const newestPending = await pending(
        "reviewQueue",
        (await create("reviewQueue")).id,
      );
      await create("reviewQueue");
      const response = await request("admin", "/api/checkout?admin=true");
      assert.equal(response.status, 200);
      const rows = response.body.orders;
      const newestIndex = rows.findIndex((o) => o.id === newestPending.id),
        oldIndex = rows.findIndex((o) => o.id === oldPending.id);
      assert.ok(newestIndex >= 0 && oldIndex >= 0 && newestIndex < oldIndex);
      let history = false;
      for (const row of rows) {
        if (row.status !== "pending_verification") history = true;
        else assert.equal(history, false);
      }
      assert.equal(
        (await order("reviewQueue", rejected.id)).status,
        "rejected",
      );
    },
  );
  await verify(
    "review correction: upload limits are shared across processes, global budgets apply, counter outage fails closed",
    async () => {
      const otherBase = "http://127.0.0.1:4337";
      const secondary = spawn(
        process.execPath,
        [
          "node_modules/next/dist/bin/next",
          "start",
          "--hostname",
          "127.0.0.1",
          "--port",
          "4337",
        ],
        { env: { ...env, NEXT_PUBLIC_SITE_URL: otherBase }, stdio: "ignore" },
      );
      const hash = (s) => createHash("sha256").update(s).digest("hex");
      const globalHash = hash("checkout-preview"),
        oldGlobal = (
          await q(
            "select hits,reset_at from public.api_rate_limits where uid=$1 and bucket='checkout-upload-global'",
            [globalHash],
          )
        ).rows[0];
      const seed = (subject, bucket, hits) =>
        q(
          "insert into public.api_rate_limits(uid,bucket,hits,reset_at) values($1,$2,$3,clock_timestamp()+interval '60 seconds') on conflict(uid,bucket) do update set hits=excluded.hits,reset_at=excluded.reset_at",
          [hash(subject), bucket, hits],
        );
      async function deniedUpload(origin, name, id) {
        return fetch(`${origin}/api/checkout/orders/${id}/receipt`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${actors[name].session.access_token}`,
            "Content-Type": "image/png",
            "X-Upload-Id": randomUUID(),
          },
          body: "SYNTHETIC INVALID IMAGE",
        });
      }
      let revoked = false;
      try {
        let ready = false;
        for (let n = 0; n < 100; n++) {
          if (secondary.exitCode !== null)
            throw Error("Secondary local app exited");
          try {
            if ((await fetch(otherBase + "/pricing")).ok) {
              ready = true;
              break;
            }
          } catch {}
          await delay(100);
        }
        assert.ok(ready);
        const o = await create("reviewRate");
        await seed(actors.reviewRate.id, "checkout-upload", 19);
        const concurrent = await Promise.all([
          deniedUpload(base, "reviewRate", o.id),
          deniedUpload(otherBase, "reviewRate", o.id),
        ]);
        assert.deepEqual(concurrent.map((r) => r.status).sort(), [400, 429]);
        assert.ok(
          Number(
            concurrent.find((r) => r.status === 429).headers.get("retry-after"),
          ) > 0,
        );
        assert.equal(
          (
            await q(
              "select hits from public.api_rate_limits where uid=$1 and bucket='checkout-upload'",
              [hash(actors.reviewRate.id)],
            )
          ).rows[0].hits,
          21,
        );
        const a = await create("reviewGlobalA"),
          b = await create("reviewGlobalB");
        await seed("checkout-preview", "checkout-upload-global", 119);
        const global = await Promise.all([
          deniedUpload(base, "reviewGlobalA", a.id),
          deniedUpload(otherBase, "reviewGlobalB", b.id),
        ]);
        assert.deepEqual(global.map((r) => r.status).sort(), [400, 429]);
        await q(
          "revoke execute on function public.take_api_rate_limit(text,text,integer,integer) from service_role",
        );
        revoked = true;
        const unavailable = await deniedUpload(
          otherBase,
          "reviewGlobalA",
          a.id,
        );
        assert.equal(unavailable.status, 503);
        assert.equal(unavailable.headers.get("retry-after"), "60");
        assert.equal((await order("reviewRate", o.id)).receipts.length, 0);
        assert.equal((await order("reviewGlobalA", a.id)).receipts.length, 0);
      } finally {
        if (revoked)
          await q(
            "grant execute on function public.take_api_rate_limit(text,text,integer,integer) to service_role",
          );
        if (oldGlobal)
          await q(
            "update public.api_rate_limits set hits=$2,reset_at=$3 where uid=$1 and bucket='checkout-upload-global'",
            [globalHash, oldGlobal.hits, oldGlobal.reset_at],
          );
        if (secondary.exitCode === null && secondary.signalCode === null) {
          const exited = new Promise((r) => secondary.once("exit", r));
          secondary.kill("SIGTERM");
          await exited;
        }
      }
    },
  );
  writeFileSync(
    `${evidence}/results.json`,
    JSON.stringify(
      {
        syntheticOnly: true,
        checks,
        productionGates: [
          "PDF sanitization and malware screening",
          "OS isolation and shared upload/concurrency limits",
        ],
        independentReleaseGatesOpen: ["R38", "L01", "L09", "L10"],
      },
      null,
      2,
    ) + "\n",
  );
}
