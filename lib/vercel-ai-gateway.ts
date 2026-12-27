/** Wire adapter, kept separate from credential sourcing so tests need no real account. */
export const TEXT_MODEL = "google/gemini-2.5-flash-lite"
const BASE = "https://ai-gateway.vercel.sh"
const MAX_OUTPUT = 16_384

type Content = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }
type Message = { role: "system" | "user" | "assistant"; content: string | Content[] }
export type ChatOptions = { messages: Message[]; model?: string; temperature?: number; max_tokens?: number; response_format?: { type: "json_object" } }
type Reply = { choices: [{ message: { content: string }; finish_reason?: string | null }] }

export class AiGatewayError extends Error {
  constructor(public readonly httpStatus?: number) {
    super(httpStatus ? `AI Gateway is currently unavailable (${httpStatus}).` : "AI Gateway is currently unavailable.")
    this.name = "AiGatewayError"
  }
}

type GatewayScope = "general" | "lesson-text"
/** Read-only view of the environment, so tests can pass plain objects. */
export type GatewayEnv = Readonly<Record<string, string | undefined>>

export function gatewayLessonTextOnly(env: GatewayEnv) {
  return env.AEROLEARN_GATEWAY_ROLLOUT === "lesson-text-only"
}

export function gatewayReady(env: GatewayEnv, scope: GatewayScope = "general") {
  const scopeMatches = scope === "lesson-text"
    ? gatewayLessonTextOnly(env)
    : !env.AEROLEARN_GATEWAY_ROLLOUT
  return scopeMatches && env.AEROLEARN_GATEWAY_ENABLED === "true" &&
    env.AEROLEARN_GATEWAY_FUNDING_MODE === "free-tier-only" &&
    env.AEROLEARN_GATEWAY_CREDITS_VERIFIED === "true" &&
    env.AEROLEARN_GATEWAY_PRIVACY_APPROVED === "true" &&
    (Boolean(env.AI_GATEWAY_API_KEY?.trim()) || env.VERCEL === "1")
}

// There is no approved no-cost voice model for student recordings.
export function gatewayVoiceReady() {
  return false
}

export function gatewayAlocReviewReady(env: GatewayEnv) {
  return gatewayReady(env) && env.AEROLEARN_GATEWAY_ALOC_REVIEW_APPROVED === "true"
}

export function gatewayLessonAutomationReady(env: GatewayEnv) {
  return gatewayReady(env) && env.AEROLEARN_GATEWAY_LESSON_AUTOMATION_ENABLED === "true"
}

export function gatewayAlocAutomationReady(env: GatewayEnv) {
  return gatewayAlocReviewReady(env) && env.AEROLEARN_GATEWAY_ALOC_SYNC_ENABLED === "true"
}

export function createGateway(options: {
  env: GatewayEnv
  token: () => Promise<string>
  fetcher: typeof fetch
}) {
  const { env, token, fetcher } = options
  // Free-credit teams can enforce no-training per request; retention is separately reviewed.
  const policy = (only: string) => ({ gateway: { only: [only], order: [only], models: [], disallowPromptTraining: true } })

  async function send(path: string, body: unknown, timeout: number, scope: GatewayScope) {
    if (!gatewayReady(env, scope)) throw new AiGatewayError(503)
    try {
      const bearer = await token()
      if (!bearer) throw new AiGatewayError(503)
      const response = await fetcher(BASE + path, {
        method: "POST",
        headers: { Authorization: `Bearer ${bearer}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(timeout),
      })
      if (!response.ok) throw new AiGatewayError(response.status)
      return await response.json() as unknown
    } catch (error) {
      if (error instanceof AiGatewayError) throw error
      // Never return or log the upstream body, credentials, or original inputs.
      throw new AiGatewayError()
    }
  }

  async function chat(
    { messages, model, max_tokens, temperature, response_format }: ChatOptions,
    timeout: number,
    scope: GatewayScope,
  ): Promise<Reply> {
    if (scope === "lesson-text" && messages.some(({ content }) => typeof content !== "string")) {
      throw new AiGatewayError(400)
    }
    if (model && model !== TEXT_MODEL) throw new AiGatewayError(503)
    if (max_tokens !== undefined && (!Number.isInteger(max_tokens) || max_tokens <= 0 || max_tokens > MAX_OUTPUT)) {
      throw new AiGatewayError(400)
    }
    const data = await send("/v1/chat/completions", {
      model: TEXT_MODEL, messages, max_tokens: max_tokens ?? 1800, temperature, response_format,
      providerOptions: policy("vertex"),
    }, timeout, scope) as Partial<Reply> | null
    const choice = data?.choices?.[0]
    if (typeof choice?.message?.content !== "string" || !choice.message.content.trim()) throw new AiGatewayError()
    return { choices: [{ message: { content: choice.message.content }, finish_reason: choice.finish_reason }] }
  }

  return {
    chat: (options: ChatOptions, timeout = 60_000) => chat(options, timeout, "general"),
    lessonText: (messages: Array<{ role: "system" | "user"; content: string }>) =>
      chat({ messages }, 60_000, "lesson-text"),
    async transcribe(_file: File): Promise<string> {
      throw new AiGatewayError(503)
    },
  }
}
