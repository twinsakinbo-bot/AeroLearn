import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { teachingHttp } from "../lib/institutional/teaching-http";
import { parseTeachingCommand } from "../lib/institutional/teaching-contracts";
import { reportTime } from "../lib/institutional/report-time";
const school = "d1000000-0000-4000-8000-000000000001",
  id = "d2000000-0000-4000-8000-000000000001";
const submit = {
  institution_id: school,
  action: "submit",
  payload: { attempt_id: id, answers: { q1: "A" } },
};
const request = (body: unknown = submit, org = school) =>
  new Request("http://localhost/api/institutional/teaching", {
    method: "POST",
    headers: {
      Authorization: "Bearer synthetic-token",
      "X-Institution-Id": org,
    },
    body: JSON.stringify(body),
  });
test("teacher contracts reject fabricated scores, caller identity, versions and arbitrary content", () => {
  assert.deepEqual(parseTeachingCommand(submit), submit);
  for (const bad of [
    { ...submit, user_id: id },
    { ...submit, payload: { ...submit.payload, score: 100 } },
    { ...submit, payload: { ...submit.payload, version: 2 } },
    { ...submit, payload: { ...submit.payload, answers: { q1: "E" } } },
    {
      institution_id: school,
      action: "create_program",
      payload: {
        id,
        term_id: id,
        opens_at: "2026-11-28T00:00:00Z",
        closes_at: "2026-11-30T00:00:00Z",
        activities: [
          {
            title: "forged",
            question_ids: ["one"],
            questions: [{ correctAnswer: "A" }],
          },
        ],
      },
    },
    { institution_id: school, action: "enable_trusted", payload: {} },
  ])
    assert.equal(parseTeachingCommand(bad), null);
});
test("WAT report times are pinned across midnight and absent/invalid records are explicit", () => {
  assert.match(
    reportTime("2026-11-01T22:59:59Z"),
    /01\/11\/2026, 23:59:59 WAT/,
  );
  assert.match(
    reportTime("2026-11-01T23:00:00Z"),
    /02\/11\/2026, 00:00:00 WAT/,
  );
  assert.equal(reportTime(null), "No submission");
  assert.equal(reportTime("invalid"), "Time unavailable");
});
test("reporting flags and missing identity fail before connecting", async () => {
  const noClient = () => {
    throw Error("No connection allowed");
  };
  assert.equal(
    (
      await teachingHttp(
        request(),
        { enabled: false, licensingEnabled: false },
        noClient,
      )
    ).status,
    404,
  );
  assert.equal(
    (
      await teachingHttp(
        new Request("http://localhost"),
        { enabled: true, licensingEnabled: true },
        noClient,
      )
    ).status,
    401,
  );
});
test("real HTTP caller transport bounds queries, omits contact data, pins tenant and sanitizes errors", async () => {
  const calls: { url: string; body: string; token: string | undefined }[] = [];
  let authBad = false,
    dbCode = "";
  const server = http.createServer(async (r, s) => {
    let body = "";
    for await (const chunk of r) body += chunk;
    calls.push({ url: r.url!, body, token: r.headers.authorization });
    s.setHeader("Content-Type", "application/json");
    if (r.url?.includes("/auth/v1/")) {
      s.statusCode = authBad ? 401 : 200;
      s.end(
        JSON.stringify(
          authBad ? { message: "invalid" } : { id, aud: "authenticated" },
        ),
      );
      return;
    }
    if (dbCode) {
      s.statusCode = 400;
      s.end(
        JSON.stringify({
          code: dbCode,
          message: "PRIVATE school keys and contacts",
        }),
      );
      return;
    }
    s.end(
      JSON.stringify({
        id,
        kind: "formative",
        learners: [{ id, alias: "SYN-A" }],
      }),
    );
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const config = {
    enabled: true,
    licensingEnabled: true,
    url: `http://127.0.0.1:${(server.address() as { port: number }).port}`,
    key: "synthetic-anon",
  };
  const get = (query: string, org: string | null = school) =>
    new Request("http://localhost/api/institutional/teaching" + query, {
      headers: {
        Authorization: "Bearer synthetic-token",
        ...(org ? { "X-Institution-Id": org } : {}),
      },
    });
  try {
    let r = await teachingHttp(request(), config);
    assert.equal(r.status, 200);
    assert.match(r.headers.get("cache-control")!, /private, no-store/);
    assert.match(r.headers.get("vary")!, /X-Institution-Id/);
    assert.ok(calls.every((c) => c.token === "Bearer synthetic-token"));
    assert.deepEqual(
      JSON.parse(calls.find((c) => c.url.includes("/rpc/"))!.body),
      {
        p_institution_id: school,
        p_action: "submit",
        p_payload: submit.payload,
      },
    );
    calls.length = 0;
    assert.equal((await teachingHttp(request(submit, id), config)).status, 400);
    assert.equal(calls.length, 1);
    assert.equal(
      (
        await teachingHttp(
          request({
            ...submit,
            payload: { ...submit.payload, extra: "x".repeat(17000) },
          }),
          config,
        )
      ).status,
      413,
    );
    for (const q of [
      "?view=report&cohort_id=" + id + "&program_id=" + id + "&export=true",
      "?view=report&cohort_id=" + id + "&program_id=" + id + "&offset=5001",
      "?view=report&cohort_id=" + id + "&program_id=" + id + "&day=2026-02-31",
      "?view=activities&user_id=" + id,
      "?view=activities&offset=0&offset=1",
      "?view=all_schools",
    ])
      assert.equal((await teachingHttp(get(q), config)).status, 400);
    calls.length = 0;
    assert.equal(
      (
        await teachingHttp(
          get(
            "?view=report&cohort_id=" +
              id +
              "&program_id=" +
              id +
              "&day=2026-11-01&offset=50",
          ),
          config,
        )
      ).status,
      200,
    );
    assert.deepEqual(JSON.parse(calls[1].body), {
      p_institution_id: school,
      p_cohort_id: id,
      p_program_id: id,
      p_day: "2026-11-01",
      p_offset: 50,
    });
    assert.equal(
      (await teachingHttp(get("?view=activities", null), config)).status,
      400,
    );
    assert.equal(
      (
        await teachingHttp(
          request({
            institution_id: school,
            action: "start",
            payload: { activity_id: id, request_id: id },
          }),
          { ...config, licensingEnabled: false },
        )
      ).status,
      403,
    );
    for (const [code, status] of [
      ["42501", 403],
      ["54000", 409],
      ["23505", 409],
      ["22023", 400],
      ["XX000", 503],
    ] as const) {
      dbCode = code;
      r = await teachingHttp(request(), config);
      assert.equal(r.status, status);
      assert.doesNotMatch(await r.text(), /PRIVATE/);
    }
    dbCode = "";
    authBad = true;
    calls.length = 0;
    assert.equal((await teachingHttp(request(), config)).status, 401);
    assert.equal(calls.length, 1);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((r) => server.close(() => r()));
  }
});
