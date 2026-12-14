import test from "node:test";
import assert from "node:assert/strict";
import {
  parseDemoSubmission,
  validateDemoFields,
} from "../lib/school-demo-contract";
import {
  reviewSchoolDemos,
  schoolPreviewEnabled,
  submitSchoolDemo,
} from "../lib/school-demo-http";
const id = "aabb0000-0000-4000-8000-000000000001";
const now = Date.parse("2026-11-28T12:00:00Z");
const fields = {
  school: "  Synthetic   School A ",
  role: "teacher",
  email: " STAFF@SCHOOL.EXAMPLE.INVALID ",
  preferred_time: "2026-12-01T10:30",
  adult_staff: true,
};
const body = { ...fields, request_id: id, website: "" };
const config = {
  enabled: true,
  hashKey: "synthetic-not-a-real-secret-123456789",
  origin: "http://local",
};
const req = (data: unknown = body, headers = {}) =>
  new Request("http://local/api/schools/demo-requests", {
    method: "POST",
    headers: {
      Origin: "http://local",
      "Content-Type": "application/json",
      ...headers,
    },
    body: typeof data === "string" ? data : JSON.stringify(data),
  });
test("partnership preview requires exact dry-run switch and cannot enable on production hosting", () => {
  for (const env of [
    {},
    { SCHOOL_PARTNERSHIP_PREVIEW_ENABLED: "true" },
    { SCHOOL_PARTNERSHIP_PREVIEW_ENABLED: "true", SCHOOL_DEMO_MODE: "live" },
    {
      SCHOOL_PARTNERSHIP_PREVIEW_ENABLED: "true",
      SCHOOL_DEMO_MODE: "dry-run",
      VERCEL_ENV: "production",
    },
  ])
    assert.equal(schoolPreviewEnabled(env), false);
  assert.equal(
    schoolPreviewEnabled({
      SCHOOL_PARTNERSHIP_PREVIEW_ENABLED: "true",
      SCHOOL_DEMO_MODE: "dry-run",
    }),
    true,
  );
});
test("adult staff fields normalize without collecting name, phone, students or messages", () => {
  const parsed = parseDemoSubmission(body, now);
  assert.equal(parsed.submission?.school, "Synthetic School A");
  assert.equal(parsed.submission?.email, "staff@school.example.invalid");
  for (const extra of [
    { name: "Learner" },
    { student_email: "student@invalid.test" },
    { message: "private" },
    { role_id: "admin" },
    { mode: "live" },
  ])
    assert.equal(
      parseDemoSubmission({ ...body, ...extra }, now).submission,
      undefined,
    );
});
test("staff validation rejects personal mailboxes, student roles, markup, controls, long fields and missing adult declaration", () => {
  for (const bad of [
    { email: "staff@GMAIL.COM" },
    { email: "staff\r\n@school.invalid" },
    { email: "staff@-bad.invalid" },
    { role: "learner" },
    { role: "constructor" },
    { school: "<script>private</script>" },
    { school: "School\u202eA" },
    { school: "a".repeat(161) },
    { adult_staff: false },
    { email: "" },
    { preferred_time: 7 },
  ])
    assert.equal(
      validateDemoFields({ ...fields, ...bad }, now).fields,
      undefined,
      JSON.stringify(bad),
    );
});
test("preferred times pin Lagos UTC+1 and reject calendar rollover, past, excessive horizon and timezone injection", () => {
  for (const preferred_time of [
    "2027-02-30T12:00",
    "2026-11-28T13:00",
    "2027-04-01T12:00",
    "2026-12-01T12:00Z",
    "2026-12-01T24:00",
  ])
    assert.equal(
      validateDemoFields({ ...fields, preferred_time }, now).fields,
      undefined,
    );
  assert.ok(validateDemoFields({ ...fields, preferred_time: "" }, now).fields);
  assert.equal(
    parseDemoSubmission({ ...body, preferred_time: undefined }, now).submission
      ?.preferred_time,
    "",
  );
});
test("disabled, cross-site, missing origin, invalid content and unavailable hash key never call storage", async () => {
  let calls = 0;
  const rpc = async () => {
    calls++;
    return { data: null, error: null };
  };
  assert.equal(
    (await submitSchoolDemo(req(), { enabled: false }, rpc, now)).status,
    404,
  );
  for (const headers of [
    { origin: "https://evil.invalid" },
    { origin: "" },
    { "sec-fetch-site": "cross-site" },
  ])
    assert.equal(
      (await submitSchoolDemo(req(body, headers), config, rpc, now)).status,
      403,
    );
  assert.equal(
    (
      await submitSchoolDemo(
        req(body, { "content-type": "text/plain" }),
        config,
        rpc,
        now,
      )
    ).status,
    400,
  );
  assert.equal(
    (await submitSchoolDemo(req(), { enabled: true }, rpc, now)).status,
    503,
  );
  assert.equal(calls, 0);
});
test("streaming form bound does not trust Content-Length and honeypot never stores or claims success", async () => {
  const rpc = async () => {
    throw Error("must not call");
  };
  assert.equal(
    (
      await submitSchoolDemo(
        req("x".repeat(4097), { "content-length": "1" }),
        config,
        rpc,
        now,
      )
    ).status,
    413,
  );
  for (const input of [
    "not json",
    [],
    null,
    { ...body, website: "spam" },
    { ...body, request_id: "private" },
  ])
    assert.equal(
      (await submitSchoolDemo(req(input), config, rpc, now)).status,
      400,
    );
});
test("public submission passes only bounded staff fields and a keyed identifier; no email delivery or raw headers", async () => {
  const calls: any[] = [];
  const rpc = async (name: string, args: unknown) => {
    calls.push({ name, args });
    return {
      data: { id, mode: "dry-run", email: "PRIVATE", counters: "PRIVATE" },
      error: null,
    };
  };
  const response = await submitSchoolDemo(
    req(body, {
      "x-forwarded-for": "192.0.2.44, 10.0.0.1",
      Cookie: "SECRET",
      Authorization: "SECRET",
    }),
    config,
    rpc,
    now,
  );
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), { id, mode: "dry-run" });
  assert.match(response.headers.get("cache-control")!, /no-store/);
  assert.match(calls[0].args.p_network_hash, /^[a-f0-9]{64}$/);
  assert.equal(calls[0].args.p_preferred_time, "2026-12-01T10:30:00+01:00");
  assert.equal(JSON.stringify(calls).includes("192.0.2.44"), false);
  assert.equal(JSON.stringify(calls).includes("SECRET"), false);
  assert.equal(calls[0].name, "school_demo_submit");
});
test("network identifiers are keyed and rotate daily without becoming public", async () => {
  const hashes: string[] = [];
  const rpc = async (_: string, args: any) => {
    hashes.push(args.p_network_hash);
    return { data: { id, mode: "dry-run" }, error: null };
  };
  await submitSchoolDemo(req(), config, rpc, now);
  await submitSchoolDemo(req(), config, rpc, now);
  await submitSchoolDemo(req(), config, rpc, now + 86400000);
  await submitSchoolDemo(
    req(),
    { ...config, hashKey: "different-synthetic-secret-1234567890" },
    rpc,
    now,
  );
  assert.equal(hashes[0], hashes[1]);
  assert.notEqual(hashes[0], hashes[2]);
  assert.notEqual(hashes[0], hashes[3]);
});
test("configured browser origin survives Next URL normalization; missing or malformed origin config fails closed", async () => {
  const rpc = async () => ({ data: { id, mode: "dry-run" }, error: null });
  const normalized = new Request(
    "http://localhost:4324/api/schools/demo-requests",
    {
      method: "POST",
      headers: {
        Origin: "http://local",
        "Content-Type": "application/json",
        "X-Forwarded-Host": "evil.invalid",
      },
      body: JSON.stringify(body),
    },
  );
  assert.equal(
    (await submitSchoolDemo(normalized, config, rpc, now)).status,
    201,
  );
  for (const origin of [
    undefined,
    "http://local/path",
    "http://user:password@local",
    "file:///local",
    "null",
  ])
    assert.equal(
      (await submitSchoolDemo(req(), { ...config, origin }, rpc, now)).status,
      503,
    );
});
test("quota, conflict and infrastructure failures are explicit, sanitized and cannot fabricate delivery", async () => {
  for (const [code, status] of [
    ["54000", 429],
    ["23505", 409],
    ["42501", 503],
    ["55000", 503],
    ["22023", 400],
  ]) {
    const response = await submitSchoolDemo(
      req(),
      config,
      async () => ({
        data: null,
        error: { code, message: "PRIVATE_DATABASE_DETAIL" },
      }),
      now,
    );
    assert.equal(response.status, status);
    assert.equal(
      (await response.text()).includes("PRIVATE_DATABASE_DETAIL"),
      false,
    );
  }
  assert.equal(
    (
      await submitSchoolDemo(
        req(),
        config,
        async () => {
          throw Error("PRIVATE");
        },
        now,
      )
    ).status,
    503,
  );
  assert.equal(
    (
      await submitSchoolDemo(
        req(),
        config,
        async () => ({ data: { id, mode: "live" }, error: null }),
        now,
      )
    ).status,
    503,
  );
});
const reviewConfig = { enabled: true, url: "http://local", key: "synthetic" };
const reviewReq = (query = "") =>
  new Request("http://local/api/institutional/demo-requests" + query, {
    headers: { Authorization: "Bearer synthetic" },
  });
test("operator review rejects switches, missing tokens and unbounded or export queries before access", async () => {
  const factory: any = () => {
    throw Error("unexpected backend");
  };
  assert.equal(
    (await reviewSchoolDemos(reviewReq(), { enabled: false }, factory)).status,
    404,
  );
  assert.equal(
    (
      await reviewSchoolDemos(
        new Request("http://local"),
        reviewConfig,
        factory,
      )
    ).status,
    401,
  );
  for (const query of [
    "?email=private",
    "?export=all",
    "?offset=0&offset=0",
    "?offset=-1",
    "?offset=1526",
  ])
    assert.equal(
      (await reviewSchoolDemos(reviewReq(query), reviewConfig, factory)).status,
      400,
    );
});
test("operator review uses live user token and RPC authority, never service-role contact reads", async () => {
  const calls: any[] = [];
  const factory: any = (...args: any[]) => {
    calls.push(args);
    return {
      auth: { getUser: async () => ({ data: { user: { id } }, error: null }) },
      rpc: async (name: string, args: any) => {
        calls.push({ name, args });
        return { data: { requests: [] }, error: null };
      },
    };
  };
  const response = await reviewSchoolDemos(
    reviewReq("?offset=25"),
    reviewConfig,
    factory,
  );
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control")!, /no-store/);
  assert.deepEqual(calls, [
    ["http://local", "synthetic", "synthetic"],
    { name: "school_demo_review", args: { p_offset: 25 } },
  ]);
});
test("revoked or ordinary staff receive restricted review without private diagnostics", async () => {
  const factory: any = () => ({
    auth: { getUser: async () => ({ data: { user: { id } }, error: null }) },
    rpc: async () => ({
      data: null,
      error: { code: "42501", message: "PRIVATE" },
    }),
  });
  const r = await reviewSchoolDemos(reviewReq(), reviewConfig, factory);
  assert.equal(r.status, 403);
  assert.equal((await r.text()).includes("PRIVATE"), false);
});
