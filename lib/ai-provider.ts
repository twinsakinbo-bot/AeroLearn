import "server-only"
import { headers } from "next/headers"
import {
  createGateway, gatewayAlocAutomationReady, gatewayAlocReviewReady, gatewayLessonAutomationReady,
  gatewayLessonTextOnly, gatewayReady, gatewayVoiceReady, TEXT_MODEL,
} from "./vercel-ai-gateway"

const client = createGateway({
  env: process.env,
  token: async () => {
    const key = process.env.AI_GATEWAY_API_KEY?.trim()
    if (key) return key
    if (process.env.VERCEL !== "1") return ""
    // Read trusted Vercel invocation context rather than a synthetic child Request
    // or a student/staff Authorization header. Resolve separately for each call.
    return (await headers()).get("x-vercel-oidc-token") ?? ""
  },
  fetcher: (...args) => fetch(...args),
})

export const aiConfigured = () => gatewayReady(process.env)
export const aiLessonTextOnly = () => gatewayLessonTextOnly(process.env)
export const aiLessonTextConfigured = () => gatewayReady(process.env, "lesson-text")
export const aiVoiceConfigured = () => gatewayVoiceReady()
export const aiAlocReviewConfigured = () => gatewayAlocReviewReady(process.env)
export const aiAlocAutomationConfigured = () => gatewayAlocAutomationReady(process.env)
export const aiLessonAutomationConfigured = () => gatewayLessonAutomationReady(process.env)
export const aiModel = TEXT_MODEL
export const aiVisionModel = TEXT_MODEL
export const chatCompletion = client.chat
export const lessonTextCompletion = client.lessonText
export const transcribeAudio = client.transcribe
