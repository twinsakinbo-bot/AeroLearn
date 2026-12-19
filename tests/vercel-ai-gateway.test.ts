import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { createGateway, gatewayAlocAutomationReady, gatewayLessonAutomationReady, TEXT_MODEL, VOICE_MODEL } from "../lib/vercel-ai-gateway"

const enabled = {
  VERCEL: "1", AEROLEARN_GATEWAY_ENABLED: "true", AEROLEARN_GATEWAY_CREDITS_VERIFIED: "true",
  AEROLEARN_GATEWAY_PRIVACY_APPROVED: "true",
}
const text = { role: "user", content: "Explain photosynthesis in a sentence." } as const
function fixture(env: NodeJS.ProcessEnv, response = () => Response.json({ choices: [{ message: { content: "Synthetic response." } }] })) {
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
  for (const gate of ["AEROLEARN_GATEWAY_ENABLED", "AEROLEARN_GATEWAY_CREDITS_VERIFIED", "AEROLEARN_GATEWAY_PRIVACY_APPROVED", "VERCEL"]) {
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

test("voice separately gated and uses Vercel's JSON transcription endpoint", async () => {
  const file = new File([Buffer.from([1, 2, 3])], "sample.webm", {type:"audio/webm"})
  const f = fixture(enabled)
  await assert.rejects(f.api.transcribe(file), /503/)
  assert.equal(f.calls.length, 0)
  const v = fixture({ ...enabled, AEROLEARN_GATEWAY_VOICE_APPROVED:"true" }, () => Response.json({ text:" A sample transcript. " }))
  assert.equal(await v.api.transcribe(file), "A sample transcript.")
  const c = v.calls[0]
  assert.equal(c.url, "https://ai-gateway.vercel.sh/v4/ai/transcription-model")
  assert.equal(new Headers(c.req.headers).get("ai-model-id"), VOICE_MODEL)
  assert.equal(c.body.audio, "AQID")
  assert.equal(c.body.mediaType, "audio/webm")
})

test("the gateway cannot automatically publish a lesson; ALOC cron has separate rights and scheduling gates", () => {
  const source = readFileSync("app/api/lessons/pipeline/route.ts", "utf8")
  assert.match(source, /status: "staff_review", review/)
  assert.doesNotMatch(source, /collection\("lessons"\)/)
  assert.equal(gatewayLessonAutomationReady(enabled), false)
  assert.equal(gatewayAlocAutomationReady({ ...enabled, AEROLEARN_GATEWAY_ALOC_SYNC_ENABLED:"true" }), false)
  assert.equal(gatewayAlocAutomationReady({ ...enabled, AEROLEARN_GATEWAY_ALOC_SYNC_ENABLED:"true", AEROLEARN_GATEWAY_ALOC_REVIEW_APPROVED:"true" }), true)
})
