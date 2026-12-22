import { UNCERTAIN_REPLY } from "./ai-tutor-reference"

const PANEL_FIELDS = new Set(["lessonId", "userMessage", "topicTitle", "subject", "content"])

export function parseLessonTextRequest(body: unknown) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null
  const data = body as Record<string, unknown>
  // The legacy panel also sends display metadata. Accept but never forward it.
  if (Object.keys(data).some(key => !PANEL_FIELDS.has(key) || typeof data[key] !== "string")) return null
  if (typeof data.lessonId !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(data.lessonId)) return null
  if (typeof data.userMessage !== "string" || !data.userMessage.trim()) return null
  return { lessonId: data.lessonId, question: data.userMessage.trim().slice(0, 2_000) }
}

const clip = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : ""

export function lessonTextMessages(lesson: Record<string, unknown>, question: string) {
  const topic = clip(lesson.topicTitle, 200)
  const subject = clip(lesson.subject, 60)
  const notes = clip(lesson.content, 3_000)
  if (!topic || !notes || lesson.isPublished === false) return null

  return [
    {
      role: "system" as const,
      content: "You are AeroLearn's tutor for Nigerian secondary students. Answer from the selected lesson notes where possible. Keep it concise and use plain text or simple bold. If unsure, say so. Do not request outside searches or tools.",
    },
    {
      role: "user" as const,
      content: `Subject: ${subject || "Not provided"}\nTopic: ${topic}\nLesson notes:\n${notes}\n\nStudent question:\n${question}`,
    },
  ]
}

export const lessonTextReply = (reply: string) => /\[\[\s*LOOKUP\s*:/i.test(reply) ? UNCERTAIN_REPLY : reply
