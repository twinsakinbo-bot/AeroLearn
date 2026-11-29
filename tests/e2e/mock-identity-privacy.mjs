/** Deterministic browser tests of the real direct examination page.
 * Synthetic private HTTP fixtures deliberately ignore AbortSignal so generation
 * guards, not just successful transport cancellation, must protect the DOM.
 */
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { expect } from "@playwright/test";

export async function verifyMockIdentityPrivacy({ browser, base, apiUrl, sessions, refreshedSession = sessions[0], retailPreview = false, evidence }) {
  assert.equal(new URL(base).hostname, "127.0.0.1");
  assert.equal(new URL(apiUrl).hostname, "127.0.0.1");
  const observations = [];
  const resumeId = "a3800000-0000-4000-8000-000000000001";
  async function fixture({ initialHolds = [], resumeCompleted = false } = {}) {
    const context = await browser.newContext({ viewport: { width: fixture.width, height: 900 } });
    await context.addCookies([{ name: "sb-127-auth-token", value: "base64-" + Buffer.from(JSON.stringify(sessions[0])).toString("base64url"), domain: "127.0.0.1", path: "/" }]);
    const external = [], errors = [];
    await context.route("**/*", route => {
      const url = new URL(route.request().url());
      if ([base, apiUrl].includes(url.origin) || url.protocol === "data:") return route.continue();
      external.push(url.origin); return route.abort();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    page.on("pageerror", error => errors.push(error.message));
    await page.clock.install();
    await page.addInitScript(({ sessions, resumeId, initialHolds, resumeCompleted }) => {
      const realFetch = window.fetch.bind(window), pending = new Map(), holds = new Set(initialHolds);
      const logs = [], started = new Set(), completed = new Set(), privateAtBRequest = [], saved = {};
      let serial = 0;
      const ownerOf = token => {
        try { return JSON.parse(atob(token.split(".")[1].replaceAll("-", "+").replaceAll("_", "/"))).sub === sessions[0].user.id ? "A" : "B"; }
        catch { return "B"; }
      };
      function attempt(owner, id = `private-${owner}-${++serial}`) {
        return { id, exam: "WAEC", subjects: ["Economics"], mode: "full", startedAt: new Date().toISOString(), durationSeconds: 60,
          label: `Private ${owner} examination label`, questions: [1, 2].map(n => ({ id: `private-${owner}-q${n}`, exam: "WAEC", subject: "Economics", year: 2026, question: `Private ${owner} question ${n}`, options: { A: `Private ${owner} alpha`, B: `Private ${owner} beta`, C: "Fixture gamma", D: "Fixture delta" }, source: `Private ${owner} source` })) };
      }
      const context = owner => ({ enabled: true, entitlement: { tier: "basic", planId: "basic", name: `Synthetic ${owner} plan`, grandfathered: false, questionLimit: 20, mockLimit: 1, mockPeriod: "week", expiresAt: null }, day: "2026-11-29", week: "2026-11-23", timezone: "Africa/Lagos", questionsUsed: 0, mocksUsed: 0, questionResetsAt: "2026-11-30T00:00:00Z", mockResetsAt: "2026-11-30T00:00:00Z" });
      window.__mockPrivacy = {
        logs, started, completed, privateAtBRequest, saved, resumeCompleted,
        hold(kind, owner = "A") { const key = `${owner}:${kind}`; started.delete(key); completed.delete(key); holds.add(key); },
        release(kind, owner = "A", failure = false) {
          const key = `${owner}:${kind}`; holds.delete(key);
          for (const resolve of pending.get(key) || []) resolve(failure);
          pending.delete(key);
        },
      };
      window.fetch = async (input, options = {}) => {
        const url = new URL(input instanceof Request ? input.url : String(input), location.href);
        const headers = new Headers(options.headers || (input instanceof Request ? input.headers : undefined));
        const owner = ownerOf((headers.get("authorization") || "").replace(/^Bearer /, ""));
        let body = {};
        try { if (typeof options.body === "string") body = JSON.parse(options.body); } catch {}
        let kind, payload;
        if (url.pathname === "/api/mock-exams") {
          kind = options.method === "POST" ? body.action : "availability";
          if (kind === "availability") payload = { subjects: [{ subject: "Economics", count: 2, withExplanations: 2 }], draftReviewAvailable: holds.has(`${owner}:availability`) && owner === "A" };
          if (kind === "start") payload = attempt(owner);
          if (kind === "checkpoint") payload = { ok: true };
          if (kind === "submit") {
            const a = attempt(owner, body.attemptId);
            payload = { result: saved[body.attemptId] || { ...a, score: 1, totalQuestions: 2, answers: body.answers, questions: a.questions.map(q => ({ ...q, correctAnswer: "A", explanation: `Private ${owner} worked explanation` })) } };
            saved[body.attemptId] = payload.result;
          }
        } else if (url.pathname === "/api/retail-learning") {
          kind = url.searchParams.has("attempt") ? "resume" : "account";
          const a = attempt(owner, resumeId);
          payload = { context: context(owner), history: [], ...(kind === "resume" ? { attempt: { ...a, answers: { [a.questions[0].id]: "A" }, result: window.__mockPrivacy.resumeCompleted ? { score: 1, answers: { [a.questions[0].id]: "A" }, questions: a.questions.map(q => ({ ...q, correctAnswer: "A", explanation: `Private ${owner} saved explanation` })) } : null } } : {}) };
        } else if (url.pathname === "/api/institutional/licensing") {
          kind = "school"; payload = { entitlement: owner === "A" ? { id: "synthetic-school-grant" } : null };
        } else if ((url.pathname.endsWith("/rest/v1/users") && (!options.method || options.method === "GET")) || (url.pathname.endsWith("/rpc/doc_query") && body.p_table === "users")) {
          kind = "profile";
          payload = [{ id: sessions[owner === "A" ? 0 : 1].user.id, version: 1, data: { role: "student", displayName: "Synthetic learner", onboardingCompleted: true, learningMode: "exam", examType: "WAEC", subjects: ["Economics"], subscription: owner === "A" ? "lifetime" : "free", proExpiresAt: null } }];
          if ((headers.get("accept") || "").includes("vnd.pgrst.object")) payload = payload[0];
        }
        if (!kind) return realFetch(input, options);
        const key = `${owner}:${kind}`;
        logs.push({ owner, kind, body });
        if (owner === "B") privateAtBRequest.push(document.body.textContent.includes("Private A"));
        started.add(key);
        // No AbortSignal listener by design. Also test late failures/finally blocks.
        const failure = holds.has(key) ? await new Promise(resolve => { pending.set(key, [...(pending.get(key) || []), resolve]); }) : false;
        completed.add(key);
        return new Response(JSON.stringify(failure ? { error: `Private ${owner} stale ${kind} error` } : payload), { status: failure ? 503 : 200, headers: { "Content-Type": "application/json" } });
      };
    }, { sessions, resumeId, initialHolds, resumeCompleted });
    return { page, context, external, errors };
  }
  const hold = (p, kind, owner = "A") => p.evaluate(({ kind, owner }) => window.__mockPrivacy.hold(kind, owner), { kind, owner });
  const release = (p, kind, owner = "A", failure = false) => p.evaluate(({ kind, owner, failure }) => window.__mockPrivacy.release(kind, owner, failure), { kind, owner, failure });
  const arrived = (p, kind, owner = "A") => p.waitForFunction(({ kind, owner }) => window.__mockPrivacy.started.has(`${owner}:${kind}`), { kind, owner });
  async function change(p, session, event = "SIGNED_IN") {
    return p.evaluate(({ session, event }) => new Promise(resolve => {
      document.cookie = session ? `sb-127-auth-token=base64-${btoa(JSON.stringify(session)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "")};path=/;SameSite=Lax` : "sb-127-auth-token=;path=/;max-age=0";
      const observed = new BroadcastChannel("sb-127-auth-token");
      observed.onmessage = () => { observed.close(); resolve(document.body.textContent.includes("Private A")); };
      const channel = new BroadcastChannel("sb-127-auth-token");
      channel.postMessage({ event, session }); channel.close();
    }), { session, event });
  }
  const setup = p => p.getByLabel("Exam type", { exact: true }).waitFor();
  async function begin(p) {
    await setup(p);
    await p.getByLabel("Exam type", { exact: true }).selectOption("WAEC");
    const subject = p.getByRole("button", { name: /^Economics 2 available/ });
    await expect(subject).toBeEnabled(); await subject.click();
    await p.getByRole("button", { name: "Start exam", exact: true }).click();
  }
  const active = (p, owner = "A") => p.getByRole("heading", { name: `Private ${owner} question 1`, exact: true }).waitFor();
  const answer = p => p.getByRole("button", { name: "A Private A alpha", exact: true }).click();
  async function submit(p) {
    await p.getByRole("button", { name: "Submit exam", exact: true }).click();
    await p.getByRole("button", { name: "Confirm submission", exact: true }).click();
  }
  async function clean(p) {
    await setup(p);
    assert.equal(await p.getByRole("timer").count(), 0);
    assert.equal(await p.getByText(/Private A/).count(), 0);
    assert.equal(await p.getByRole("heading", { name: "1 of 2 correct" }).count(), 0);
    assert.equal(await p.getByRole("dialog").count(), 0);
    assert.equal(await p.getByRole("button", { name: "Start exam", exact: true }).isDisabled(), true);
    assert.equal(await p.getByLabel("Exam type", { exact: true }).inputValue(), "JAMB");
    assert.equal(await p.getByLabel("Activity length").inputValue(), "full");
    assert.ok((await p.evaluate(() => window.__mockPrivacy.privateAtBRequest)).every(v => !v), "Private DOM removed before any new learner request");
    const logs = await p.evaluate(() => window.__mockPrivacy.logs);
    assert.ok(logs.filter(r => r.owner === "B").every(r => !JSON.stringify(r.body).includes("private-A")), "No old answers or attempt may be sent with another account's token");
  }
  async function run(name, execute, options = {}) {
    const f = await fixture(options);
    try {
      await f.page.goto(base + "/app/mock-exams" + (options.query || ""));
      await execute(f.page);
      assert.deepEqual(f.external, []); assert.deepEqual(f.errors, []);
      observations.push({ name, width: fixture.width, passed: true });
      console.log(`PASS: R38 ${fixture.width}px ${name}`);
    } finally { await f.context.close(); }
  }
  for (const width of [360, 1280]) {
    fixture.width = width;
    await run("active identity switch clears questions, answers, dialogs, calculator and timer", async p => {
      await begin(p); await active(p); await answer(p);
      await p.getByRole("button", { name: "Open practice calculator", exact: true }).click();
      assert.equal(await change(p, sessions[1]), false, "Private DOM cleared in the identity notification"); await clean(p);
      const before = await p.evaluate(() => window.__mockPrivacy.logs.length);
      await p.clock.fastForward(61000);
      const later = await p.evaluate(() => window.__mockPrivacy.logs);
      assert.equal(later.slice(before).filter(r => ["submit", "checkpoint"].includes(r.kind)).length, 0);
      await begin(p); await active(p, "B");
      const starts = await p.evaluate(() => window.__mockPrivacy.logs.filter(r => r.kind === "start"));
      assert.notEqual(starts[0].body.requestId, starts[1].body.requestId);
      await p.getByRole("button", { name: "Submit exam", exact: true }).click();
      await expect(p.getByRole("dialog")).toContainText("0 of 2 answered");
    });
    await run("completed identity switch clears scores, answers and worked review without erasing history", async p => {
      await begin(p); await active(p); await answer(p); await submit(p);
      await p.getByRole("heading", { name: "1 of 2 correct" }).waitFor();
      const saved = await p.evaluate(() => JSON.stringify(window.__mockPrivacy.saved));
      await change(p, sessions[1]); await clean(p);
      assert.equal(await p.evaluate(() => JSON.stringify(window.__mockPrivacy.saved)), saved);
    });
    for (const completed of [false, true]) await run(`same-account TOKEN_REFRESHED preserves ${completed ? "results" : "active exam, answers and deadline"}`, async p => {
      await begin(p); await active(p); await answer(p);
      if (completed) { await submit(p); await p.getByRole("heading", { name: "1 of 2 correct" }).waitFor(); }
      else await p.clock.runFor(30000);
      await change(p, refreshedSession, "TOKEN_REFRESHED");
      if (completed) await p.getByRole("heading", { name: "1 of 2 correct" }).waitFor();
      else {
        await active(p); await p.clock.runFor(1000);
        await p.getByRole("button", { name: "Submit exam", exact: true }).click();
        await expect(p.getByRole("dialog")).toContainText("1 of 2 answered");
        await p.getByRole("button", { name: "Keep working", exact: true }).click();
        await p.clock.fastForward(31000);
        await p.getByRole("heading", { name: "1 of 2 correct" }).waitFor();
      }
      const logs = await p.evaluate(() => window.__mockPrivacy.logs);
      assert.equal(logs.filter(r => r.kind === "start").length, 1);
      assert.equal(logs.filter(r => r.kind === "submit").length, 1);
    });
    for (const kind of ["start", "submit"]) await run(`same-account refresh accepts its pending ${kind} exactly once`, async p => {
      await setup(p);
      if (kind === "start") { await hold(p, kind); await begin(p); }
      else { await begin(p); await active(p); await answer(p); await hold(p, kind); await submit(p); }
      await arrived(p, kind); await change(p, refreshedSession, "TOKEN_REFRESHED"); await release(p, kind);
      if (kind === "start") await active(p);
      else await p.getByRole("heading", { name: "1 of 2 correct" }).waitFor();
      assert.equal(await p.evaluate(kind => window.__mockPrivacy.logs.filter(r => r.kind === kind).length, kind), 1);
    });
    for (const failure of [false, true]) await run(`delayed start ${failure ? "failure" : "success"} cannot restore old content or settle new loading state`, async p => {
      await setup(p); await hold(p, "start"); await begin(p); await arrived(p, "start");
      await change(p, sessions[1]); await clean(p);
      await hold(p, "start", "B"); await begin(p); await arrived(p, "start", "B");
      await release(p, "start", "A", failure);
      await p.waitForFunction(() => window.__mockPrivacy.completed.has("A:start"));
      await expect(p.getByRole("button", { name: "Preparing…", exact: true })).toBeDisabled();
      assert.equal(await p.getByText(/Private A/).count(), 0);
      await release(p, "start", "B"); await active(p, "B");
    });
    for (const failure of [false, true]) await run(`delayed submit ${failure ? "failure" : "success"} cannot restore old answers or results`, async p => {
      await begin(p); await active(p); await answer(p); await hold(p, "submit"); await submit(p); await arrived(p, "submit");
      await change(p, sessions[1]); await clean(p);
      await release(p, "submit", "A", failure);
      await p.waitForFunction(() => window.__mockPrivacy.completed.has("A:submit")); await clean(p);
    });
    await run("delayed checkpoint error and queued timers cannot affect the new learner", async p => {
      await begin(p); await active(p); await hold(p, "checkpoint"); await answer(p);
      await p.clock.runFor(350); await arrived(p, "checkpoint");
      await change(p, sessions[1]); await clean(p); await release(p, "checkpoint", "A", true);
      await p.clock.fastForward(61000); await clean(p);
      assert.equal(await p.getByText(/Answers have not been backed up/).count(), 0);
    });
    await run("delayed availability cannot restore draft access", async p => {
      await setup(p); await hold(p, "availability"); await p.getByLabel("Exam type", { exact: true }).selectOption("WAEC");
      await arrived(p, "availability"); await change(p, sessions[1]); await clean(p);
      await release(p, "availability"); await p.clock.runFor(1); await clean(p);
      assert.equal(await p.getByRole("button", { name: "Review draft Mathematics" }).count(), 0);
    });
    await run("A to B to A does not resurrect an earlier A session", async p => {
      await setup(p); await hold(p, "start"); await begin(p); await arrived(p, "start");
      await change(p, sessions[1]); await clean(p); await change(p, sessions[0]); await setup(p);
      await release(p, "start"); await p.clock.runFor(1); await clean(p);
    });
    await run("delayed profile cannot restore the previous learner's access state", async p => {
      await setup(p); await hold(p, "profile"); await change(p, refreshedSession, "TOKEN_REFRESHED"); await arrived(p, "profile");
      await change(p, sessions[1]); await clean(p); await release(p, "profile"); await p.clock.runFor(1); await clean(p);
      if (!retailPreview) await expect(p.getByRole("heading", { name: "Free tier limit", exact: true })).toBeVisible();
    });
    await run("delayed school authorization cannot restore the old examination context", async p => {
      await arrived(p, "school"); await change(p, sessions[1]); await clean(p);
      await release(p, "school"); await p.clock.runFor(1); await clean(p);
      assert.equal(new URL(p.url()).searchParams.has("institution"), false);
      assert.equal(await p.getByText(/School formative revision access/).count(), 0);
    }, { query: "?institution=a3800000-0000-4000-8000-000000000002", initialHolds: ["A:school"] });
    await run("unmount invalidates a pending request even after returning as the same learner", async p => {
      await setup(p); await hold(p, "start"); await begin(p); await arrived(p, "start");
      await p.locator('a[href="/app/progress"]').first().evaluate(el => el.click()); await p.waitForURL("**/app/progress");
      await p.locator('a[href="/app/mock-exams"]').first().evaluate(el => el.click()); await setup(p);
      await release(p, "start"); await p.clock.runFor(1); await clean(p);
    });
    await run("sign-out removes private content before redirect and rejects late submission", async p => {
      await begin(p); await active(p); await hold(p, "submit"); await submit(p); await arrived(p, "submit");
      await change(p, null, "SIGNED_OUT"); await p.waitForURL("**/auth/login**");
      await release(p, "submit"); await p.clock.runFor(1);
      assert.equal(await p.getByText(/Private A/).count(), 0);
    });
    if (retailPreview) for (const completed of [false, true]) await run(`delayed saved ${completed ? "result" : "attempt"} cannot cross identities`, async p => {
      await arrived(p, "resume"); await change(p, sessions[1]); await clean(p);
      assert.equal(new URL(p.url()).searchParams.has("resume"), false);
      await release(p, "resume"); await p.clock.runFor(1); await clean(p);
    }, { query: `?resume=${resumeId}`, initialHolds: ["A:resume"], resumeCompleted: completed });
  }
  mkdirSync(evidence, { recursive: true });
  writeFileSync(`${evidence}/mock-identity-privacy.json`, JSON.stringify({ passed: observations.length, observations, fixtures: "Synthetic private fetch responses ignore AbortSignal; actual browser Auth observer, React page, clock and DOM; no production data or transactions" }, null, 2));
  return observations;
}
