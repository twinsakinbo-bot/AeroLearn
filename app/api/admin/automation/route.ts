import { NextResponse } from "next/server"

import { requireAdmin } from "@/lib/api-auth"
import { getAdminDb } from "@/lib/db-admin"
import { aiAlocAutomationConfigured, aiLessonAutomationConfigured } from "@/lib/ai-provider"
import cronConfig from "@/vercel.json"
import { HOLIDAY_PROMO_CAMPAIGN, HOLIDAY_TRIAL_MAX_SEATS } from "@/lib/holiday-promo"
import { webSearchConfigured, webSearchProvider } from "@/lib/web-search"

export async function GET(request: Request) {
  const gate = await requireAdmin(request)
  if (!gate.ok) return gate.response
  const db = getAdminDb()
  const [lessonJob, alocJob, statusEmail, settings, receipts, openReports, holidayTrialDoc] = await Promise.all([
    db.collection("settings").doc("automation-lessons").get(),
    db.collection("settings").doc("automation-aloc").get(),
    db.collection("settings").doc("automation-status-email").get(),
    db.collection("settings").get(),
    db.collection("verificationRequests").where("status", "==", "pending").get(),
    db.collection("reports").where("status", "==", "open").get(),
    db.collection("settings").doc(`holiday-trial-${HOLIDAY_PROMO_CAMPAIGN}`).get(),
  ])
  const drafts = settings.docs.filter((row) => row.id.startsWith("lesson-pipeline-"))
  const count = (status: string) => drafts.filter((row) => row.data().status === status).length
  const lessons = lessonJob.data() || {}
  const aloc = alocJob.data() || {}
  const email = statusEmail.data() || {}
  const holidayTrialClaimed = Number(holidayTrialDoc.data()?.claimedCount ?? 0)
  return NextResponse.json({
    lessonJob: {
      lastResults: Array.isArray(lessons.lastResults) ? lessons.lastResults : lessons.lastResult ? [lessons.lastResult] : [],
      history: Array.isArray(lessons.history) ? lessons.history.slice(-30).reverse() : Array.isArray(lessons.lastResults) ? lessons.lastResults : lessons.lastResult ? [lessons.lastResult] : [],
      sourceErrors: Array.isArray(lessons.sourceErrors) ? lessons.sourceErrors : [],
      updatedAt: lessons.updatedAt || null,
    },
    alocJob: {
      paused: false,
      lastResult: aloc.lastResult || null,
      history: Array.isArray(aloc.history) ? aloc.history.slice(-30).reverse() : aloc.lastResult ? [aloc.lastResult] : [],
      updatedAt: aloc.updatedAt || null,
    },
    email: { lastSentDay: email.lastSentDay || null, sentAt: email.sentAt || null },
    counts: { published: count("published"), awaitingReview: count("awaiting_ai_review") + count("staff_review"), needsRevision: count("needs_revision"), pendingReceipts: receipts.size, openReports: openReports.size },
    holidayTrial: { claimed: holidayTrialClaimed, limit: HOLIDAY_TRIAL_MAX_SEATS },
    configured: {
      lessons: Boolean(process.env.CRON_SECRET && aiLessonAutomationConfigured()),
      aloc: Boolean(process.env.CRON_SECRET && process.env.ALOC_ACCESS_TOKEN && aiAlocAutomationConfigured()),
      email: Boolean(process.env.CRON_SECRET && process.env.RESEND_API_KEY),
      webSearch: webSearchConfigured(),
      webSearchProvider: webSearchProvider(),
    },
    schedules: cronConfig.crons.filter((item) => item.path.startsWith("/api/automation/")),
  })
}
