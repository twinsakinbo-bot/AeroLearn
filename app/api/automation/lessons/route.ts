import { NextResponse } from "next/server"

import { aiLessonAutomationConfigured } from "@/lib/ai-provider"
import { requireSchedulerOrAdmin } from "@/lib/api-auth"
import { listCurriculumSubjects } from "@/lib/curriculum-research"
import { getAdminDb } from "@/lib/db-admin"
import { LESSON_TRACKS } from "@/lib/constants"
import { GET as readPipeline, POST as runPipeline } from "@/app/api/lessons/pipeline/route"

export const maxDuration = 300

type Plan = { topics: Array<{ title: string }> }
type Draft = { status: "writing" | "awaiting_ai_review" | "needs_revision" | "staff_review" | "published" } | null

// Priority order ensures JAMB, WAEC, SS 3, and JSS 3 get generated right alongside JSS 1-2 & SS 1-2.
const AUTOMATION_TRACK_ORDER = ["JAMB", "WAEC", "SS 3", "JSS 3", "SS 2", "SS 1", "JSS 2", "JSS 1"] as const

async function execute(request: Request) {
  const startedAt = Date.now()
  const gate = await requireSchedulerOrAdmin(request)
  if (!gate.ok) return gate.response
  if (!aiLessonAutomationConfigured()) return NextResponse.json({ skipped: true, reason: "AI automation is not enabled." })
  if (!process.env.CRON_SECRET && gate.uid === "cron") {
    return NextResponse.json({ error: "CRON_SECRET is required." }, { status: 503 })
  }

  const db = getAdminDb()
  const stateRef = db.collection("settings").doc("automation-lessons")
  const state = (await stateRef.get()).data() || {}
  const perTrack: Array<Array<{ classLevel: string; subject: string }>> = []
  const sourceErrors: string[] = []
  const tracks = AUTOMATION_TRACK_ORDER.filter((t) => (LESSON_TRACKS as readonly string[]).includes(t))
  for (const classLevel of tracks) {
    try {
      const subjects = await listCurriculumSubjects(classLevel)
      if (subjects.length) {
        perTrack.push(subjects.map((subject) => ({ classLevel, subject })))
      }
    } catch (error) {
      sourceErrors.push(`${classLevel}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  const combinations: Array<{ classLevel: string; subject: string }> = []
  const maxLen = Math.max(0, ...perTrack.map((list) => list.length))
  for (let i = 0; i < maxLen; i++) {
    for (const list of perTrack) {
      if (list[i]) combinations.push(list[i])
    }
  }
  if (!combinations.length) {
    return NextResponse.json({ error: "No curriculum or exam syllabus subjects are reachable.", sourceErrors }, { status: 503 })
  }

  const headers = new Headers({ authorization: request.headers.get("authorization") || "", "content-type": "application/json" })
  const start = Number.isInteger(state.cursor) ? state.cursor % combinations.length : 0
  const tasks: Array<{ index: number; classLevel: string; subject: string; action: "plan" | "write" | "review"; topicTitle?: string }> = []
  for (let offset = 0; offset < combinations.length && tasks.length < 3; offset++) {
    const index = (start + offset) % combinations.length
    const { classLevel, subject } = combinations[index]
    const query = new URLSearchParams({ classLevel, subject })
    const read = await readPipeline(new Request(`https://aerolearn.local/api/lessons/pipeline?${query}`, { headers }))
    if (!read.ok) {
      sourceErrors.push(`${classLevel} ${subject}: ${(await read.json()).error || read.status}`)
      continue
    }
    const data = await read.json() as { plan: Plan | null; drafts: Draft[] }
    let action: "plan" | "write" | "review"
    let topicTitle: string | undefined
    if (!data.plan) {
      action = "plan"
    } else {
      const topicIndex = data.plan.topics.findIndex((_, i) => data.drafts[i]?.status !== "published" && data.drafts[i]?.status !== "staff_review")
      if (topicIndex < 0) continue
      topicTitle = data.plan.topics[topicIndex].title
      action = data.drafts[topicIndex]?.status === "awaiting_ai_review" ? "review" : "write"
    }
    tasks.push({ index, classLevel, subject, action, topicTitle })
  }
  if (!tasks.length) {
    const outcome = { status: "complete", at: new Date().toISOString() }
    await stateRef.set({ cursor: 0, lastResult: outcome, sourceErrors: sourceErrors.slice(0, 12), updatedAt: new Date() }, { merge: true })
    return NextResponse.json({ outcome, sourceErrors: sourceErrors.slice(0, 12) })
  }
  // Reserve time to persist outcomes before the 300-second Vercel limit.
  const budgetMs = Math.max(10_000, 280_000 - (Date.now() - startedAt))
  const outcomes = await Promise.all(tasks.map(async (task) => {
    try {
      const run = await runPipeline(new Request("https://aerolearn.local/api/lessons/pipeline", {
        method: "POST", headers,
        body: JSON.stringify({ action: task.action, classLevel: task.classLevel, subject: task.subject, topicTitle: task.topicTitle, budgetMs }),
      }))
      const result = await run.json().catch(() => ({}))
      return {
        classLevel: task.classLevel, subject: task.subject, topicTitle: task.topicTitle || null, action: task.action,
        status: run.ok ? result.draft?.status || "planned" : "failed",
        error: run.ok ? null : String(result.error || `Request failed (${run.status})`).slice(0, 400),
        at: new Date().toISOString(),
      }
    } catch (error) {
      return {
        classLevel: task.classLevel, subject: task.subject, topicTitle: task.topicTitle || null, action: task.action,
        status: "failed", error: error instanceof Error ? error.message.slice(0, 400) : "Lesson job failed",
        at: new Date().toISOString(),
      }
    }
  }))
  const retryTask = tasks.find((_, index) => ["failed", "needs_revision"].includes(outcomes[index].status))
  await stateRef.set({
    // A failed or rejected topic is the next daily starting point. Published
    // topics are skipped by the reader, so later subjects still make progress.
    cursor: retryTask?.index ?? (tasks[tasks.length - 1].index + 1) % combinations.length,
    lastResult: outcomes[outcomes.length - 1], lastResults: outcomes,
    history: [...(Array.isArray(state.history) ? state.history : []), ...outcomes].slice(-30),
    sourceErrors: sourceErrors.slice(0, 12), updatedAt: new Date(),
  }, { merge: true })
  return NextResponse.json({ outcomes, sourceErrors: sourceErrors.slice(0, 12) })
}

export const GET = execute
export const POST = execute
