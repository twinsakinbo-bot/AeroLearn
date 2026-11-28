import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import {
  meteredAttempt,
  billableUsage,
  opaqueProviderReference,
  type AiScope,
  type Ledger,
  AiCostError,
} from "../lib/ai-cost-core";
const scope = (): AiScope => ({
  actor: "synthetic-account",
  org: null,
  term: null,
  system: false,
  feature: "tutor",
  signal: new AbortController().signal,
});
const config = {
  provider: "stub",
  model: "approved",
  mode: "chat" as const,
  bytes: 128,
  bound: 200,
  images: 0,
  output: 20,
};
const valid = {
  id: "synthetic-ref",
  model: "approved",
  choices: [{ message: { content: "PRIVATE_RESPONSE_SENTINEL" } }],
  usage: {
    prompt_tokens: 80,
    completion_tokens: 20,
    prompt_tokens_details: { cached_tokens: 10 },
    total_tokens: 100,
  },
};
function fixture() {
  const calls: Array<{ name: string; args: Record<string, any> }> = [];
  let state = "new",
    sent = 0;
  const ledger: Ledger = async (name, args) => {
    calls.push({ name, args });
    if (name === "ai_cost_reserve") {
      state = "reserved";
      return {
        data: {
          state,
          replayed: false,
          approved_model: "approved",
          pricing_contract: "exact-model-v1",
        },
        error: null,
      };
    }
    const action = args.p_action;
    if (action === "observe") {
      const evidence = args.p_units.model_evidence || {};
      const proof = Boolean(
        evidence["body-model"] || evidence["x-coarena-model"],
      );
      return {
        data: {
          state,
          model_verified: proof && !args.p_units.model_mismatch,
          integrity_failure: Boolean(
            args.p_units.model_mismatch ||
              (args.p_units.model_complete && !proof),
          ),
        },
        error: null,
      };
    }
    if (action === "dispatch") {
      if (state !== "reserved")
        return { data: { dispatch: false, state }, error: null };
      state = "dispatched";
      return { data: { dispatch: true, state }, error: null };
    }
    if (action === "settle") state = "settled";
    if (action === "release" && state === "reserved") state = "released";
    if (action === "uncertain" && state === "dispatched") state = "uncertain";
    return { data: { state }, error: null };
  };
  return {
    calls,
    ledger,
    get state() {
      return state;
    },
    get sent() {
      return sent;
    },
    invoke: async () => {
      sent++;
      return { body: valid, ok: true };
    },
  };
}
test("every execution reserves, dispatches and settles explicit billable categories; no content in ledger", async () => {
  const f = fixture();
  await meteredAttempt(scope(), f.ledger, config, f.invoke);
  assert.equal(f.sent, 1);
  assert.deepEqual(
    f.calls.map((c) => c.args.p_action || "reserve"),
    ["reserve", "dispatch", "observe", "settle"],
  );
  assert.deepEqual(
    f.calls.find((c) => c.args.p_action === "settle")!.args.p_units.input,
    80,
  );
  assert.equal(
    f.calls.find((c) => c.args.p_action === "settle")!.args.p_units.cached,
    10,
  );
  assert.equal(
    JSON.stringify(f.calls).includes("PRIVATE_RESPONSE_SENTINEL"),
    false,
  );
  assert.equal(f.state, "settled");
});
test("budget, unknown price and unavailable counters deny before transport", async () => {
  for (const code of ["54000", "42501", "55000"]) {
    let sent = 0;
    const ledger: Ledger = async () => ({ data: null, error: { code } });
    await assert.rejects(
      meteredAttempt(scope(), ledger, config, async () => {
        sent++;
        return { body: valid, ok: true };
      }),
      (e) =>
        e instanceof AiCostError &&
        e.status === (code === "54000" ? 429 : code === "42501" ? 403 : 503),
    );
    assert.equal(sent, 0);
  }
});
test("pre-dispatch cancellation releases without transport", async () => {
  const f = fixture(),
    s = scope(),
    c = new AbortController();
  c.abort();
  s.signal = c.signal;
  await assert.rejects(meteredAttempt(s, f.ledger, config, f.invoke));
  assert.equal(f.sent, 0);
  assert.equal(f.state, "released");
  assert.ok(!f.calls.some((c) => c.args.p_action === "dispatch"));
});
test("timeout and cancellation after dispatch retain uncertain reservation", async () => {
  for (const kind of ["timeout", "cancel"]) {
    const f = fixture(),
      s = scope(),
      c = new AbortController();
    s.signal = c.signal;
    await assert.rejects(
      meteredAttempt(s, f.ledger, config, async () => {
        if (kind === "cancel") c.abort();
        throw new DOMException(
          "Synthetic fault",
          kind === "timeout" ? "TimeoutError" : "AbortError",
        );
      }),
    );
    assert.equal(f.state, "uncertain");
    assert.ok(!f.calls.some((c) => c.args.p_action === "release"));
  }
});
test("ambiguous dispatch ACK never sends and retains liability", async () => {
  const f = fixture();
  let sent = 0;
  const ledger: Ledger = async (n, a) =>
    a.p_action === "dispatch"
      ? { data: null, error: { code: "08006" } }
      : f.ledger(n, a);
  await assert.rejects(
    meteredAttempt(scope(), ledger, config, async () => {
      sent++;
      return { body: valid, ok: true };
    }),
  );
  assert.equal(sent, 0);
  assert.ok(f.calls.some((c) => c.args.p_action === "uncertain"));
  assert.ok(!f.calls.some((c) => c.args.p_action === "release"));
});
test("missing, partial or unsupported usage is unknown, never zero", async () => {
  for (const usage of [
    undefined,
    {},
    { prompt_tokens: 10, completion_tokens: 2 },
    { ...valid.usage, search_requests: 1 },
    { ...valid.usage, total_tokens: 999 },
  ]) {
    const f = fixture();
    await meteredAttempt(scope(), f.ledger, config, async () => ({
      body: { ...valid, usage },
      ok: true,
    }));
    assert.equal(f.state, "uncertain");
    assert.ok(
      !f.calls.some(
        (c) => c.args.p_action === "settle" || c.args.p_action === "release",
      ),
    );
  }
});
test("failed provider response with actual billing settles its usage", async () => {
  const f = fixture();
  await assert.rejects(
    meteredAttempt(scope(), f.ledger, config, async () => ({
      body: { ...valid, error: { code: "upstream_error" } },
      ok: false,
      status: 502,
    })),
    (e) => e instanceof AiCostError && e.retryable,
  );
  assert.equal(f.state, "settled");
});
test("failed settlement cannot return unaccounted output or release its reservation", async () => {
  const f = fixture();
  const ledger: Ledger = async (n, a) =>
    a.p_action === "settle"
      ? { data: null, error: { code: "22023" } }
      : f.ledger(n, a);
  await assert.rejects(meteredAttempt(scope(), ledger, config, f.invoke));
  assert.equal(f.state, "uncertain");
  assert.ok(!f.calls.some((c) => c.args.p_action === "release"));
});
test("retry and alternate model need fresh reservation; denial cannot invoke fallback", async () => {
  const f = fixture();
  await assert.rejects(
    meteredAttempt(scope(), f.ledger, config, async () => {
      throw new DOMException("Timeout", "TimeoutError");
    }),
  );
  let sent = 0;
  const denied: Ledger = async () => ({ data: null, error: { code: "54000" } });
  await assert.rejects(
    meteredAttempt(
      scope(),
      denied,
      { ...config, model: "approved-backup" },
      async () => {
        sent++;
        return { body: valid, ok: true };
      },
    ),
  );
  assert.equal(sent, 0);
  assert.equal(f.state, "uncertain");
});
test("reserve replay never executes provider twice", async () => {
  const f = fixture();
  const replay: Ledger = async () => ({
    data: { state: "reserved", replayed: true },
    error: null,
  });
  await assert.rejects(meteredAttempt(scope(), replay, config, f.invoke));
  assert.equal(f.sent, 0);
});
test("billable normalization includes cached and reasoning without double counting; audio requires explicit byte billing", () => {
  assert.deepEqual(
    billableUsage(
      {
        ...valid,
        usage: {
          ...valid.usage,
          completion_tokens_details: { reasoning_tokens: 7 },
        },
      },
      "chat",
    ),
    { input: 80, output: 20, cached: 10 },
  );
  assert.equal(
    billableUsage(
      {
        ...valid,
        usage: {
          ...valid.usage,
          prompt_tokens_details: { cached_tokens: 10, audio_tokens: 2 },
        },
      },
      "chat",
    ),
    null,
  );
  assert.deepEqual(billableUsage({ usage: { input_bytes: 1024 } }, "audio"), {
    input: 1024,
    output: 0,
    cached: 0,
  });
  assert.equal(billableUsage({ usage: { duration: 60 } }, "audio"), null);
});
test("all inference routes retain mandatory server scope; no alternate provider transport in browser/jobs", () => {
  const expected = [
    "ai-chat",
    "ai-quiz",
    "ai-flashcards",
    "ai-tutor",
    "ai-essay-grader",
    "lessons/generate-draft",
    "lessons/pipeline",
    "aloc/review",
  ];
  for (const path of expected) {
    const source = readFileSync(`app/api/${path}/route.ts`, "utf8");
    assert.match(source, /export const POST = withAiAuthorization/);
  }
  const allFiles = (path: string): string[] =>
    readdirSync(path, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? allFiles(path + "/" + e.name) : [path + "/" + e.name],
    );
  for (const path of [
    ...allFiles("app"),
    ...allFiles("lib"),
    ...allFiles("desktop-app/src"),
  ].filter(
    (x) => /\.(tsx?|mjs|js)$/.test(x) && !x.endsWith("ai-provider.ts"),
  )) {
    assert.doesNotMatch(
      readFileSync(path, "utf8"),
      /https:\/\/(?:coarena\.ai\/api|obasi-ai\.vercel\.app\/api)/,
      path,
    );
  }
  assert.match(
    readFileSync("lib/ai-provider.ts", "utf8"),
    /currentAiScope\(\)/,
  );
});

test("financial provider references reject arbitrary response text and URLs", () => {
  assert.equal(opaqueProviderReference("a student name"), undefined);
  assert.equal(
    opaqueProviderReference("https://provider.test/student-name"),
    undefined,
  );
  assert.equal(
    opaqueProviderReference("chatcmpl-abc123456789"),
    "chatcmpl-abc123456789",
  );
  assert.equal(
    opaqueProviderReference("00000000-0000-4000-8000-000000000001"),
    "00000000-0000-4000-8000-000000000001",
  );
});
