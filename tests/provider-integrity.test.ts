import test from "node:test";
import assert from "node:assert/strict";
import {
  meteredAttempt,
  AiCostError,
  financeError,
  type AiScope,
  type Ledger,
} from "../lib/ai-cost-core";
import {
  headerObservation,
  readProviderResponse,
} from "../lib/ai-provider-observation";
import { retryLessonAi } from "../lib/lesson-retry";
const model = "approved-model",
  ref = "req-headerSynthetic1234";
const config = {
  provider: "stub",
  model,
  mode: "chat" as const,
  bytes: 100,
  bound: 200,
  images: 0,
  output: 300,
};
const valid = {
  model,
  choices: [{ message: { content: "PRIVATE_RESPONSE_9" } }],
  usage: {
    prompt_tokens: 400,
    completion_tokens: 200,
    total_tokens: 600,
    prompt_tokens_details: { cached_tokens: 0 },
  },
};
function fixture() {
  const calls: any[] = [],
    refs: Record<string, string> = {},
    models: Record<string, string> = {};
  let state = "new",
    mismatch = false,
    settles = 0,
    reads = 0;
  const scope: AiScope = {
    actor: "synthetic",
    org: null,
    term: null,
    system: false,
    feature: "tutor",
    signal: new AbortController().signal,
  };
  const ledger: Ledger = async (name, args) => {
    calls.push({ name, args });
    if (name === "ai_cost_reserve") {
      state = "reserved";
      return {
        data: {
          state,
          replayed: false,
          approved_model: model,
          pricing_contract: "exact-model-v1",
        },
        error: null,
      };
    }
    const u = args.p_units as any;
    if (args.p_action === "dispatch") {
      state = "dispatched";
      return { data: { dispatch: true, state }, error: null };
    }
    if (u?.provider_refs) Object.assign(refs, u.provider_refs);
    if (u?.model_evidence) Object.assign(models, u.model_evidence);
    mismatch ||= Boolean(u?.model_mismatch);
    if (args.p_action === "observe") {
      const proof = Boolean(models["x-coarena-model"] || models["body-model"]);
      mismatch ||= Boolean(u.model_complete && !proof);
      if (mismatch) state = "uncertain";
      return {
        data: {
          state,
          model_verified: proof && !mismatch,
          integrity_failure: mismatch,
        },
        error: null,
      };
    }
    if (args.p_action === "settle") {
      settles++;
      state = "settled";
    }
    if (args.p_action === "uncertain" && state === "dispatched")
      state = "uncertain";
    return { data: { state }, error: null };
  };
  const response = (
    body: unknown,
    headers: Record<string, string> = {},
    status = 200,
  ) =>
    new Response(JSON.stringify(body), {
      status,
      headers: {
        "x-coarena-request-id": ref,
        "x-coarena-model": model,
        ...headers,
      },
    });
  const run = (r: Response) =>
    meteredAttempt(scope, ledger, config, (event, observe) =>
      readProviderResponse(r, model, observe),
    );
  return {
    scope,
    ledger,
    run,
    response,
    calls,
    refs,
    get state() {
      return state;
    },
    get settles() {
      return settles;
    },
    get mismatch() {
      return mismatch;
    },
  };
}
test("header correlation is observed before first body read and retained with body ID", async () => {
  const f = fixture();
  const r = f.response({ ...valid, id: "chatcmpl-bodySynthetic123" });
  const getReader = r.body!.getReader.bind(r.body);
  Object.defineProperty(r.body, "getReader", {
    value: () => {
      assert.ok(f.calls.some((c) => c.args.p_action === "observe"));
      assert.equal(f.refs["x-coarena-request-id"], ref);
      return getReader();
    },
  });
  await f.run(r);
  assert.equal(f.state, "settled");
  assert.equal(f.refs["body-id"], "chatcmpl-bodySynthetic123");
  assert.equal(f.refs["x-coarena-request-id"], ref);
  assert.ok(!JSON.stringify(f.calls).includes("PRIVATE_RESPONSE_9"));
});
test("only allowlisted opaque IDs survive; arbitrary headers and malformed IDs are omitted", () => {
  const o = headerObservation(
    new Headers({
      "x-coarena-request-id": "Bearer SECRET",
      "x-request-id": "req-Synthetic123456",
      "request-id": "https://provider.invalid/private",
      authorization: "SECRET",
      "set-cookie": "SECRET",
    }),
    model,
  );
  assert.deepEqual(o.provider_refs, { "x-request-id": "req-Synthetic123456" });
  assert.ok(!JSON.stringify(o).includes("SECRET"));
});
for (const kind of ["read-error", "timeout-after-headers", "invalid-json"])
  test(`${kind} preserves header-only correlation and forbids speculative redispatch`, async () => {
    const f = fixture();
    const r =
      kind === "invalid-json"
        ? new Response("PRIVATE_INVALID_JSON", {
            headers: { "x-coarena-request-id": ref, "x-coarena-model": model },
          })
        : ({
            headers: new Headers({
              "x-coarena-request-id": ref,
              "x-coarena-model": model,
            }),
            status: 200,
            ok: true,
            body: {
              getReader: () => ({
                read: async () => {
                  throw kind === "read-error"
                    ? Error("PRIVATE_BODY_FAILURE")
                    : new DOMException("PRIVATE_TIMEOUT", "TimeoutError");
                },
              }),
            },
          } as Response);
    await assert.rejects(
      f.run(r),
      (e) =>
        e instanceof AiCostError &&
        !e.retryable &&
        !e.message.includes("PRIVATE_"),
    );
    assert.equal(f.refs["x-coarena-request-id"], ref);
    assert.equal(f.state, "uncertain");
    assert.equal(f.settles, 0);
    const n = f.calls.length;
    await assert.rejects(f.run(f.response(valid)));
    assert.equal(f.calls.length, n);
  });
test("late HTTP 200 error settles reliable matching-model usage but is never learner success", async () => {
  const f = fixture();
  await assert.rejects(
    f.run(
      f.response({
        ...valid,
        error: { code: "insufficient_quota", message: "PRIVATE_ERROR" },
      }),
    ),
    (e) => e instanceof AiCostError && e.status === 429 && !e.retryable,
  );
  assert.equal(f.state, "settled");
  assert.equal(f.settles, 1);
  assert.equal(f.refs["x-coarena-request-id"], ref);
  assert.ok(!JSON.stringify(f.calls).includes("PRIVATE_ERROR"));
});
test("late HTTP 200 error with missing billing stays held and correlated", async () => {
  const f = fixture();
  await assert.rejects(
    f.run(f.response({ error: { message: "PRIVATE_ERROR" } })),
  );
  assert.equal(f.state, "uncertain");
  assert.equal(f.settles, 0);
  assert.equal(f.refs["x-coarena-request-id"], ref);
});
for (const kind of [
  "header-conflict",
  "body-conflict",
  "substitution",
  "reason-only",
  "no-model",
])
  test(`${kind} blocks unapproved response and requested-rate settlement`, async () => {
    const f = fixture();
    let body: any = { ...valid },
      headers: any = {};
    if (kind === "header-conflict")
      headers["x-coarena-model"] = "unapproved-model";
    if (kind === "body-conflict") body.model = "PRIVATE_UNAPPROVED_MODEL";
    if (kind === "substitution")
      headers = {
        "x-coarena-substituted-from": model,
        "x-coarena-substituted-to": "unapproved-model",
      };
    if (kind === "reason-only")
      headers["x-coarena-substitution-reason"] = "PRIVATE_REASON";
    let r = f.response(body, headers);
    if (kind === "no-model") {
      delete body.model;
      r = new Response(JSON.stringify(body), {
        headers: { "x-coarena-request-id": ref },
      });
    }
    await assert.rejects(
      f.run(r),
      (e) => e instanceof AiCostError && !e.retryable,
    );
    assert.equal(f.state, "uncertain");
    assert.equal(f.settles, 0);
    assert.equal(f.mismatch, true);
    assert.equal(f.refs["x-coarena-request-id"], ref);
    assert.ok(!JSON.stringify(f.calls).includes("PRIVATE_UNAPPROVED_MODEL"));
    assert.ok(!JSON.stringify(f.calls).includes("PRIVATE_REASON"));
  });
test("valid response with unknown usage may complete once, but nested generation retry cannot redispatch", async () => {
  const f = fixture();
  await f.run(f.response({ model, choices: valid.choices }));
  assert.equal(f.state, "uncertain");
  assert.equal(f.scope.uncertain, true);
  const n = f.calls.length;
  await assert.rejects(
    f.run(f.response(valid)),
    (e) => e instanceof AiCostError && !e.retryable,
  );
  assert.equal(f.calls.length, n);
});
test("non-retryable authorization, budget and counter errors preserve object/status through lesson retry", async () => {
  for (const code of ["42501", "54000", "55000"]) {
    const error = financeError(code);
    let calls = 0,
      waits = 0;
    await assert.rejects(
      retryLessonAi(
        async () => {
          calls++;
          throw error;
        },
        Date.now() + 300000,
        async () => {
          waits++;
        },
      ),
      (e) => e === error,
    );
    assert.equal(calls, 1);
    assert.equal(waits, 0);
  }
});
test("exhausted explicitly retryable errors preserve the last typed error", async () => {
  const error = new AiCostError(502, "Synthetic known-billed transient", true);
  let calls = 0;
  await assert.rejects(
    retryLessonAi(
      async () => {
        calls++;
        throw error;
      },
      Date.now() + 300000,
      async () => {},
    ),
    (e) => e === error,
  );
  assert.equal(calls, 6);
});

test("malformed usage cannot hide body correlation or a model conflict", async () => {
  const f = fixture();
  await assert.rejects(
    f.run(
      f.response({
        ...valid,
        id: "chatcmpl-malformedUsage123",
        model: "PRIVATE_MODEL",
        usage: { ...valid.usage, completion_tokens_details: 7 },
      }),
    ),
  );
  assert.equal(f.refs["body-id"], "chatcmpl-malformedUsage123");
  assert.equal(f.refs["x-coarena-request-id"], ref);
  assert.equal(f.mismatch, true);
  assert.equal(f.settles, 0);
  assert.ok(!JSON.stringify(f.calls).includes("PRIVATE_MODEL"));
});
