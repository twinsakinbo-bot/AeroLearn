import { NextRequest, NextResponse } from "next/server"
import { Resend } from "resend"

import { requireAdmin } from "@/lib/api-auth"
import {
  buildChristmasPromoEmail,
  CHRISTMAS_EMAIL_CAMPAIGN_ID,
} from "@/lib/christmas-email"
import { getAdminDb } from "@/lib/db-admin"
import { MAIL_FROM } from "@/lib/email-template"
import { unsubscribeHeaders, unsubscribeUrl } from "@/lib/email-unsubscribe"

export const maxDuration = 300

const NO_STORE = { "Cache-Control": "private, no-store, max-age=0" }
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function readStringArray(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === "string") : []
}

function getEligibleRecipients(
  docs: Array<{ id: string; data: () => Record<string, unknown> }>,
): Array<{ uid: string; email: string; name: string }> {
  const seenEmails = new Set<string>()
  const recipients: Array<{ uid: string; email: string; name: string }> = []
  for (const row of docs) {
    const data = row.data()
    if (data.studyEmailsEnabled === false) continue
    const email = typeof data.email === "string" ? data.email.trim().toLowerCase() : ""
    if (!email || !EMAIL_RE.test(email) || seenEmails.has(email)) continue
    seenEmails.add(email)
    const rawName =
      typeof data.displayName === "string"
        ? data.displayName
        : typeof data.fullName === "string"
          ? data.fullName
          : typeof data.name === "string"
            ? data.name
            : ""
    const firstName = rawName.trim().split(/\s+/)[0] || "there"
    recipients.push({ uid: row.id, email, name: firstName })
  }
  return recipients
}

/**
 * GET /api/admin/christmas-email
 *
 * Returns recipient counts and send progress for the 2026 Christmas & Holiday Promo email.
 */
export async function GET(request: NextRequest) {
  const gate = await requireAdmin(request)
  if (!gate.ok) return gate.response

  try {
    const db = getAdminDb()
    const [usersSnap, campaignSnap] = await Promise.all([
      db.collection("users").get(),
      db.collection("settings").doc(CHRISTMAS_EMAIL_CAMPAIGN_ID).get(),
    ])
    const recipients = getEligibleRecipients(usersSnap.docs)
    const sentSet = new Set(readStringArray(campaignSnap.data()?.sentUids))
    const alreadySentCount = recipients.filter((r) => sentSet.has(r.uid)).length

    return NextResponse.json(
      {
        configured: Boolean(process.env.RESEND_API_KEY),
        campaignId: CHRISTMAS_EMAIL_CAMPAIGN_ID,
        eligibleCount: recipients.length,
        alreadySentCount,
        remainingCount: Math.max(0, recipients.length - alreadySentCount),
        totalSentRecorded: sentSet.size,
        lastSentAt: campaignSnap.data()?.lastSentAt || null,
      },
      { headers: NO_STORE },
    )
  } catch (error) {
    console.error("Failed to load Christmas email status:", error)
    return NextResponse.json(
      { error: "Could not load Christmas email status." },
      { status: 500, headers: NO_STORE },
    )
  }
}

/**
 * POST /api/admin/christmas-email
 *
 * Body options:
 * - `{ testEmail: "admin@example.com" }` — sends one preview email
 * - `{ sendAll: true }` — sends to every eligible student not already recorded in `sentUids`
 */
export async function POST(request: NextRequest) {
  const gate = await requireAdmin(request)
  if (!gate.ok) return gate.response

  const resendKey = process.env.RESEND_API_KEY
  if (!resendKey) {
    return NextResponse.json(
      { error: "Email service (RESEND_API_KEY) is not configured on this server." },
      { status: 503, headers: NO_STORE },
    )
  }

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const testEmail = typeof body?.testEmail === "string" ? body.testEmail.trim().toLowerCase() : ""
  const sendAll = body?.sendAll === true

  const resend = new Resend(resendKey)

  if (testEmail) {
    if (!EMAIL_RE.test(testEmail)) {
      return NextResponse.json({ error: "Enter a valid test email address." }, { status: 400, headers: NO_STORE })
    }
    const { subject, html } = buildChristmasPromoEmail({ name: "Friend", unsubscribeUrl: null })
    const result = await resend.emails.send({
      from: MAIL_FROM.hello,
      to: testEmail,
      subject: `[TEST] ${subject}`,
      html,
    })
    if (result.error) {
      return NextResponse.json(
        { error: result.error.message || "Could not send test email." },
        { status: 502, headers: NO_STORE },
      )
    }
    return NextResponse.json({ testSent: true, to: testEmail }, { headers: NO_STORE })
  }

  if (!sendAll) {
    return NextResponse.json(
      { error: "Provide either testEmail or sendAll: true." },
      { status: 400, headers: NO_STORE },
    )
  }

  try {
    const db = getAdminDb()
    const campaignRef = db.collection("settings").doc(CHRISTMAS_EMAIL_CAMPAIGN_ID)
    const [usersSnap, campaignSnap] = await Promise.all([
      db.collection("users").get(),
      campaignRef.get(),
    ])
    const recipients = getEligibleRecipients(usersSnap.docs)
    const sentUids = new Set(readStringArray(campaignSnap.data()?.sentUids))
    const queue = recipients.filter((r) => !sentUids.has(r.uid))

    let sent = 0
    let failed = 0
    const newlySent: string[] = []
    const BATCH_SIZE = 10

    for (let i = 0; i < queue.length; i += BATCH_SIZE) {
      const batch = queue.slice(i, i + BATCH_SIZE)
      const results = await Promise.allSettled(
        batch.map(async (recipient) => {
          const unsub = unsubscribeUrl(recipient.uid, recipient.email)
          const { subject, html } = buildChristmasPromoEmail({
            name: recipient.name,
            unsubscribeUrl: unsub,
          })
          const response = await resend.emails.send({
            from: MAIL_FROM.hello,
            to: recipient.email,
            subject,
            html,
            headers: unsubscribeHeaders(unsub),
          })
          if (response.error) throw new Error(response.error.message || "Resend error")
          return recipient.uid
        }),
      )
      for (const res of results) {
        if (res.status === "fulfilled") {
          sent++
          newlySent.push(res.value)
          sentUids.add(res.value)
        } else {
          failed++
          console.error("Christmas email send failure:", res.reason)
        }
      }
      if (newlySent.length > 0) {
        await campaignRef.set(
          {
            campaign: CHRISTMAS_EMAIL_CAMPAIGN_ID,
            sentUids: Array.from(sentUids),
            lastSentAt: new Date().toISOString(),
            lastBatchSent: sent,
            lastBatchFailed: failed,
          },
          { merge: true },
        )
      }
    }

    return NextResponse.json(
      {
        sent,
        failed,
        skippedAlreadySent: recipients.length - queue.length,
        totalEligible: recipients.length,
        totalSentRecorded: sentUids.size,
      },
      { headers: NO_STORE },
    )
  } catch (error) {
    console.error("Christmas email blast failed:", error)
    return NextResponse.json(
      { error: "Christmas email blast failed. Progress so far has been saved — you can retry safely." },
      { status: 500, headers: NO_STORE },
    )
  }
}
