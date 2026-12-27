import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { createGateway, gatewayAlocAutomationReady, gatewayLessonAutomationReady, TEXT_MODEL, gatewayVoiceReady } from "../lib/vercel-ai-gateway"

const enabled = {
  VERCEL: "1", AEROLEARN_GATEWAY_ENABLED: "true", AEROLEARN_GATEWAY_FUNDING_MODE: "free-tier-only", AEROLEARN_GATEWAY_CREDITS_VERIFIED: "true",
  AEROLEARN_GATEWAY_PRIVACY_APPROVED: "true",
}
const text = { role: "user", content: "Explain photosynthesis in a sentence." } as const
function fixture(env: Record<string, string | undefined>, response = () => Response.json({ choices: [{ message: { content: "Synthetic response." } }] })) {
  const calls: Array<{ url: string; req: RequestInit; body: any }> = []
  let tokens = 0
  const api = createGateway({ env, token: async () => `fake-oidc-${++tokens}`,
    fetcher: async (url, req) => {
      calls.push({ url: String(url), req: req!, body: JSON.parse(String(req?.body)) })
      return response()
    },
  })
  return { api, calls, tokens: () => tokens }
}

test("missing verification stops before credentials or any provider call", async () => {
  for (const gate of ["AEROLEARN_GATEWAY_ENABLED", "AEROLEARN_GATEWAY_FUNDING_MODE", "AEROLEARN_GATEWAY_CREDITS_VERIFIED", "AEROLEARN_GATEWAY_PRIVACY_APPROVED", "VERCEL"]) {
    const f = fixture({ ...enabled, [gate]: "" })
    await assert.rejects(f.api.chat({ messages: [text] }), /503/)
    assert.equal(f.calls.length, 0)
    assert.equal(f.tokens(), 0)
  }
})

test("text and image share a fixed no-training Gateway model; credential resolved per dispatch", async () => {
  const f = fixture(enabled)
  await f.api.chat({ messages: [text], response_format: { type: "json_object" } })
  await f.api.chat({ messages: [{ role: "user", content: [
    { type: "text", text: "Read sample." }, { type: "image_url", image_url: { url: "https://example.test/test.png" } },
  ] }] })
  for (const [i, c] of f.calls.entries()) {
    assert.equal(c.url, "https://ai-gateway.vercel.sh/v1/chat/completions")
    assert.equal(new Headers(c.req.headers).get("Authorization"), `Bearer fake-oidc-${i + 1}`)
    assert.equal(c.body.model, TEXT_MODEL)
    assert.deepEqual(c.body.providerOptions.gateway, { only: ["vertex"], order: ["vertex"], models: [], disallowPromptTraining: true })
    assert.equal(c.req.redirect, "error")
  }
  assert.equal(f.calls[1].body.messages[0].content[1].type, "image_url")
})

test("wrong model, excess output or a billing/privacy denial never uses another model or provider", async () => {
  const f = fixture(enabled, () => new Response("private upstream diagnostic", { status: 402 }))
  await assert.rejects(f.api.chat({ messages: [text], model: "unknown/other" }))
  await assert.rejects(f.api.chat({ messages: [text], max_tokens: 100_000 }))
  assert.equal(f.calls.length, 0)
  await assert.rejects(f.api.chat({ messages: [text] }), e => e instanceof Error && e.message.includes("402") && !e.message.includes("private"))
  assert.equal(f.calls.length, 1)
})

test("voice remains off even if an old flag says enabled; never call a priced model", async () => {
  const f = fixture({ ...enabled, AEROLEARN_GATEWAY_VOICE_APPROVED: "true" })
  assert.equal(gatewayVoiceReady(), false)
  await assert.rejects(f.api.transcribe(new File(["sample"], "sample.webm", { type: "audio/webm" })), /503/)
  assert.equal(f.calls.length, 0)
  assert.equal(f.tokens(), 0)
})

test("the gateway cannot automatically publish a lesson; ALOC cron has separate rights and scheduling gates", () => {
  const source = readFileSync("app/api/lessons/pipeline/route.ts", "utf8")
  assert.match(source, /status: "staff_review", review/)
  assert.doesNotMatch(source, /collection\("lessons"\)/)
  assert.equal(gatewayLessonAutomationReady(enabled), false)
  assert.equal(gatewayAlocAutomationReady({ ...enabled, AEROLEARN_GATEWAY_ALOC_SYNC_ENABLED:"true" }), false)
  assert.equal(gatewayAlocAutomationReady({ ...enabled, AEROLEARN_GATEWAY_ALOC_SYNC_ENABLED:"true", AEROLEARN_GATEWAY_ALOC_REVIEW_APPROVED:"true" }), true)
})

test("restricted rollout cannot dispatch general chat or enable staff and ALOC AI even if opted in", async () => {
  const env = {
    ...enabled, AEROLEARN_GATEWAY_ROLLOUT: "lesson-text-only",
    AEROLEARN_GATEWAY_ALOC_SYNC_ENABLED: "true", AEROLEARN_GATEWAY_ALOC_REVIEW_APPROVED: "true",
    AEROLEARN_GATEWAY_LESSON_AUTOMATION_ENABLED: "true",
  }
  const f = fixture(env)
  await assert.rejects(f.api.chat({ messages: [text] }), /503/)
  assert.equal(gatewayAlocAutomationReady(env), false)
  assert.equal(gatewayLessonAutomationReady(env), false)
  assert.equal(f.calls.length, 0)
  assert.equal(f.tokens(), 0)
  await f.api.lessonText([text])
  assert.equal(f.calls.length, 1)
  assert.equal(typeof f.calls[0].body.messages[0].content, "string")
})

test("restricted rollout is not inferred from a typo and still needs all gate attestations", async () => {
  for (const env of [
    enabled,
    { ...enabled, AEROLEARN_GATEWAY_ROLLOUT: "lesson-text-onyl" },
    { ...enabled, AEROLEARN_GATEWAY_ROLLOUT: "lesson-text-only", AEROLEARN_GATEWAY_ENABLED: "false" },
    { ...enabled, AEROLEARN_GATEWAY_ROLLOUT: "lesson-text-only", AEROLEARN_GATEWAY_PRIVACY_APPROVED: "" },
    { ...enabled, AEROLEARN_GATEWAY_ROLLOUT: "lesson-text-only", AEROLEARN_GATEWAY_CREDITS_VERIFIED: "" },
  ]) {
    const f = fixture(env)
    await assert.rejects(f.api.lessonText([text]), /503/)
    assert.equal(f.calls.length, 0)
    assert.equal(f.tokens(), 0)
  }
  const typo = fixture({ ...enabled, AEROLEARN_GATEWAY_ROLLOUT: "lesson-text-onyl" })
  await assert.rejects(typo.api.chat({ messages: [text] }), /503/)
  assert.equal(typo.calls.length, 0)
})
