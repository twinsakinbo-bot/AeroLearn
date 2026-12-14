/** Real local Auth/PostgREST/RLS with synthetic adult staff; no delivery service. */
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
export async function verifySchoolPartnership({
  pool,
  actors,
  cfg,
  request,
  browser,
  base,
}) {
  assert.match(cfg.API_URL, /^http:\/\/127\.0\.0\.1:59321$/);
  const evidence = "docs/evidence/schools";
  mkdirSync(evidence, { recursive: true });
  const endpoint = "/api/institutional/demo-requests";
  assert.equal(
    (await request("operator", endpoint)).status,
    403,
    "database defaults off",
  );
  await pool.query("update school_partnership.controls set enabled=true");
  // Learner/staff/retail identities are real JWTs; even legacy site-admin isn't sufficient.
  for (const actor of ["teacher", "learner", "retail", "adminA", "adminB"]) {
    assert.equal((await request(actor, endpoint)).status, 403);
    assert.ok(
      (
        await actors[actor].client.rpc("school_demo_submit", {
          p_request_id: crypto.randomUUID(),
          p_school: "Synthetic School",
          p_role: "teacher",
          p_email: "adult@school.example.invalid",
          p_preferred_time: null,
          p_adult_staff: true,
          p_network_hash: "a".repeat(64),
        })
      ).error,
    );
    assert.ok(
      (
        await actors[actor].client
          .schema("school_partnership")
          .from("requests")
          .select("*")
      ).error,
    );
  }
  assert.deepEqual((await request("operator", endpoint)).body.requests, []);
  const operatorContext = await browser.newContext({
    viewport: { width: 360, height: 900 },
  });
  await operatorContext.addCookies([
    {
      name: "sb-127-auth-token",
      value:
        "base64-" +
        Buffer.from(JSON.stringify(actors.operator.session)).toString(
          "base64url",
        ),
      domain: "127.0.0.1",
      path: "/",
    },
  ]);
  const operatorPage = await operatorContext.newPage();
  operatorPage.setDefaultTimeout(60000);
  await operatorPage.goto(base + "/app/institutional/partnership");
  await operatorPage
    .getByText("No test requests to review. No messages have been sent.", {
      exact: true,
    })
    .waitFor();
  await operatorPage.screenshot({
    path: evidence + "/operator-empty-360.png",
    fullPage: true,
  });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 1000 },
    timezoneId: "America/Los_Angeles",
  });
  const external = [],
    privateRoutes = [];
  await context.route("**/*", (route) => {
    const u = new URL(route.request().url());
    if (
      u.protocol.startsWith("http") &&
      ![new URL(base).origin, cfg.API_URL].includes(u.origin)
    ) {
      external.push(u.origin);
      return route.abort();
    }
    if (/contact|email-drip|ai-chat|ai-quiz|automation/.test(u.pathname))
      privateRoutes.push(u.pathname);
    return route.continue();
  });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));
  page.setDefaultTimeout(60000);
  const future =
    new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10) + "T10:30";
  const submit = () =>
    page.getByRole("button", {
      name: "Request a staff demonstration",
      exact: true,
    });
  async function fill(width) {
    await page
      .getByLabel("School name", { exact: false })
      .fill(`Synthetic Partnership School ${width}`);
    await page
      .getByLabel("Your staff role", { exact: false })
      .selectOption("teacher");
    await page
      .getByLabel("Institutional email", { exact: false })
      .fill(`adult${width}@school.example.invalid`);
    await page.getByLabel("Preferred time", { exact: false }).fill(future);
    await page.getByRole("checkbox").check();
  }
  async function screenshot(name, fullPage = false) {
    await page.screenshot({ path: `${evidence}/${name}.png`, fullPage });
  }
  for (const width of [1280, 360]) {
    await page.setViewportSize({ width, height: 900 });
    const r = await page.goto(base + "/schools");
    assert.equal(r.status(), 200);
    await page
      .getByRole("heading", {
        name: "Exam revision for Nigerian secondary schools.",
      })
      .waitFor();
    await page.evaluate(() => document.fonts.ready);
    // Hide Next's development-tools chrome only; page exceptions still fail this suite.
    await page.addStyleTag({
      content: "nextjs-portal { display:none !important; }",
    });
    assert.ok(
      await page
        .locator('meta[name="robots"]')
        .getAttribute("content")
        .then((x) => x.includes("noindex")),
    );
    await screenshot(`schools-${width}`, true);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
      "no document overflow",
    );
    assert.deepEqual(
      await page.locator("h1").evaluate((e) => getComputedStyle(e).color),
      "rgb(243, 246, 252)",
      "hero heading must remain high contrast on fixed navy",
    );
    await page
      .locator("summary")
      .filter({ hasText: "Is school AI part of the offer?" })
      .focus();
    await page.keyboard.press("Enter");
    const content = await page.locator("main").innerText();
    for (const unsupported of [
      /₦\d/,
      /trusted by/i,
      /guaranteed results/i,
      /partner schools/i,
    ])
      assert.doesNotMatch(content, unsupported);
    assert.match(
      content,
      /School AI and external AI execution remain disabled/,
    );
    // Keyboard skip target and required labels/errors. No mouse-only control or modal.
    await page.keyboard.press("Control+Home");
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Skip to content" });
    await skip.focus();
    await page.keyboard.press("Enter");
    assert.equal(await page.evaluate(() => location.hash), "#main");
    await submit().click();
    assert.equal(
      await page.evaluate(() => document.activeElement.id),
      "school",
    );
    await page
      .getByRole("alert")
      .filter({ hasText: "Check the highlighted" })
      .waitFor();
    await fill(width);
    // A saved-but-lost response must retry the same opaque ID and create exactly one row.
    const ids = [],
      statuses = [];
    let attempt = 0;
    let release;
    await page.route("**/api/schools/demo-requests", async (route) => {
      ids.push(route.request().postDataJSON().request_id);
      const response = await route.fetch();
      statuses.push(response.status());
      if (attempt++ === 0) {
        await route.abort("failed");
        return;
      }
      await new Promise((resolve) => {
        release = resolve;
      });
      await route.fulfill({ response });
    });
    await submit().click();
    await page
      .getByRole("alert")
      .filter({ hasText: "Check your connection" })
      .waitFor();
    assert.equal(
      statuses[0],
      201,
      "the deliberately lost response must represent a committed save",
    );
    await screenshot(`form-error-${width}`);
    const retry = submit().click();
    await page
      .getByRole("button", { name: "Saving preview request…" })
      .waitFor();
    await screenshot(`form-loading-${width}`);
    for (let n = 0; n < 100 && !release; n++) await page.waitForTimeout(20);
    assert.ok(release, "server returned idempotent retry");
    release();
    await retry;
    await page
      .getByRole("heading", { name: "Preview request saved" })
      .waitFor();
    assert.equal(new Set(ids).size, 1);
    assert.deepEqual(statuses, [201, 201]);
    await screenshot(`form-success-${width}`);
    await page.unroute("**/api/schools/demo-requests");
    const records = (
      await pool.query(
        "select * from school_partnership.requests where email=$1",
        [`adult${width}@school.example.invalid`],
      )
    ).rows;
    assert.equal(records.length, 1);
    assert.equal(records[0].mode, "dry-run");
    assert.equal(
      records[0].preferred_time.toISOString().slice(11, 16),
      "09:30",
      "preferred time is WAT, not browser timezone",
    );
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    assert.doesNotMatch(
      await page.evaluate(() =>
        JSON.stringify({
          local: { ...localStorage },
          session: { ...sessionStorage },
        }),
      ),
      /adult1280|adult360|Synthetic Partnership|school\.example\.invalid/,
    );
    if (width === 360) {
      await page.getByRole("button", { name: "Switch to dark theme" }).click();
      await page.locator("html.dark").waitFor();
      assert.equal(
        await page.locator("h1").evaluate((e) => getComputedStyle(e).color),
        "rgb(243, 246, 252)",
      );
      assert.equal(
        await page
          .getByRole("heading", { name: "Keep teaching at the centre." })
          .evaluate((e) => getComputedStyle(e).color),
        "rgb(238, 242, 251)",
      );
      await page.emulateMedia({ reducedMotion: "reduce" });
      assert.equal(
        await page
          .locator("h1")
          .evaluate((e) => getComputedStyle(e).animationName),
        "none",
      );
      await page.evaluate(() => scrollTo(0, 0));
      await screenshot("schools-dark-360");
      await page.getByRole("button", { name: "Switch to light theme" }).click();
    }
  }
  // HTTP server-side validation is exercised independently of the form's client checks.
  const send = (body, origin = base) =>
    fetch(base + "/api/schools/demo-requests", {
      method: "POST",
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        "X-Forwarded-For": "192.0.2.180",
      },
      body: JSON.stringify(body),
    });
  const body = {
    request_id: crypto.randomUUID(),
    school: "Synthetic HTTP School",
    role: "principal",
    email: "staff@http.school.example.invalid",
    preferred_time: "",
    adult_staff: true,
    website: "",
  };
  assert.equal(
    (await send({ ...body, student: "must not collect" })).status,
    400,
  );
  assert.equal((await send({ ...body, adult_staff: false })).status, 400);
  assert.equal((await send({ ...body, website: "bot" })).status, 400);
  assert.equal((await send(body, "https://evil.invalid")).status, 403);
  const missingAuth = await fetch(base + endpoint);
  assert.equal(missingAuth.status, 401);
  await pool.query("update school_partnership.controls set enabled=false");
  assert.equal((await send(body)).status, 503);
  await pool.query("update school_partnership.controls set enabled=true");
  for (let i = 0; i < 3; i++)
    assert.equal(
      (await send({ ...body, request_id: crypto.randomUUID() })).status,
      201,
    );
  const capped = await send({ ...body, request_id: crypto.randomUUID() });
  assert.equal(capped.status, 429);
  assert.ok(capped.headers.get("retry-after"));
  const review = await request("operator", endpoint);
  assert.equal(review.status, 200);
  const directReview = await fetch(base + endpoint, {
    headers: {
      Authorization: `Bearer ${actors.operator.session.access_token}`,
    },
  });
  assert.match(directReview.headers.get("cache-control"), /no-store/);
  assert.equal(review.body.requests.length, 5);
  assert.doesNotMatch(
    JSON.stringify(review.body),
    /network_hash|counters|prompt|response/,
  );
  for (const width of [1280, 360]) {
    await operatorPage.setViewportSize({ width, height: 900 });
    const dismiss = operatorPage.getByRole("button", {
      name: "Dismiss streak message",
      exact: true,
    });
    if (await dismiss.count()) await dismiss.click();
    await operatorPage
      .getByRole("button", { name: "Refresh private queue" })
      .click();
    await operatorPage
      .getByRole("heading", { name: "Synthetic HTTP School", exact: true })
      .first()
      .waitFor();
    assert.ok(
      await operatorPage.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await operatorPage.screenshot({
      path: `${evidence}/operator-${width}.png`,
      fullPage: true,
    });
  }
  await operatorPage.route("**/api/institutional/demo-requests*", (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ error: "Synthetic private queue outage." }),
    }),
  );
  await operatorPage
    .getByRole("button", { name: "Refresh private queue" })
    .click();
  await operatorPage
    .getByRole("alert")
    .filter({ hasText: "Synthetic private queue outage" })
    .waitFor();
  assert.equal(
    await operatorPage
      .getByText("adult360@school.example.invalid", { exact: true })
      .count(),
    0,
    "error clears stale contact data",
  );
  await operatorPage.unroute("**/api/institutional/demo-requests*");
  await pool.query(
    "update institutional_private.operators set active=false where user_id=$1",
    [actors.operator.id],
  );
  assert.equal(
    (await request("operator", endpoint)).status,
    403,
    "same JWT immediately loses private access",
  );
  await operatorPage
    .getByRole("button", { name: "Refresh private queue" })
    .click();
  await operatorPage
    .getByRole("alert")
    .filter({ hasText: "Active owner-controlled operator access is required" })
    .waitFor();
  await operatorPage.screenshot({
    path: evidence + "/operator-restricted-360.png",
    fullPage: true,
  });
  await pool.query(
    "update institutional_private.operators set active=true where user_id=$1",
    [actors.operator.id],
  );
  const target = review.body.requests[0].id;
  const deleted = await fetch(base + endpoint, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${actors.operator.session.access_token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ id: target }),
  });
  assert.equal(deleted.status, 200);
  assert.equal(
    (
      await pool.query(
        "select count(*)::int n from school_partnership.requests where id=$1",
        [target],
      )
    ).rows[0].n,
    0,
  );
  assert.equal(
    (
      await pool.query(
        "select count(*)::int n from school_partnership.deleted_ids where id=$1",
        [target],
      )
    ).rows[0].n,
    1,
  );
  assert.deepEqual(external, []);
  assert.deepEqual(
    pageErrors,
    [],
    "no page runtime errors masked by screenshot styling",
  );
  assert.deepEqual(privateRoutes, []);
  for (const path of [
    "app/api/schools/demo-requests/route.ts",
    "app/api/institutional/demo-requests/route.ts",
    "lib/school-demo-http.ts",
  ])
    assert.doesNotMatch(
      readFileSync(path, "utf8"),
      /Resend|sendEmail|ai-provider|email-drip|webhook/,
    );
  await context.close();
  await operatorContext.close();
  const summary =
    "PASS: schools 360px/1280px, keyboard/labels/overflow, client and real HTTP validation, lost-save idempotent retry, loading/error/success, WAT preference, private no-store real PostgREST operator review, staff/learner/direct-RPC denials, same-JWT revocation, database outage/off switch, transactional quota, deletion/tombstone; synthetic adult details only. No external browser requests, email/contact/AI routes, delivery worker, booking or publication.\n";
  writeFileSync(evidence + "/summary.txt", summary);
  console.log(summary);
}
