import { createHash } from "node:crypto"
import { NextRequest, NextResponse } from "next/server"

import { requireUser } from "@/lib/api-auth"
import { getAdminDb } from "@/lib/db-admin"
import { canonicalizeEmail } from "@/lib/email-canonical"
import {
  evaluateHolidayTrialClaim,
  HOLIDAY_PROMO_CAMPAIGN,
  HOLIDAY_PROMO_END_LABEL,
  HOLIDAY_TRIAL_COOKIE,
  HOLIDAY_TRIAL_DAYS,
  HOLIDAY_TRIAL_MAX_SEATS,
  isHolidayPromoActive,
  type HolidayTrialCampaignState,
} from "@/lib/holiday-promo"
import { isProUser } from "@/lib/plan-access"
import { clientIp } from "@/lib/rate-limit"
import { enforceSharedRateLimit } from "@/lib/shared-rate-limit"
import { getSupabaseAdmin } from "@/lib/supabase/admin"

const CAMPAIGN_DOC_ID = `holiday-trial-${HOLIDAY_PROMO_CAMPAIGN}`
const NO_STORE = { "Cache-Control": "private, no-store, max-age=0" }

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex")
}

function readStringArray(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === "string") : []
}

function parseCampaignState(data: Record<string, unknown> | undefined): HolidayTrialCampaignState {
  const claimedUids = readStringArray(data?.claimedUids)
  const rawCount = typeof data?.claimedCount === "number" && Number.isInteger(data.claimedCount)
    ? data.claimedCount
    : claimedUids.length
  return {
    claimedCount: Math.max(rawCount, claimedUids.length),
    claimedUids,
    emailHashes: readStringArray(data?.emailHashes),
    deviceHashes: readStringArray(data?.deviceHashes),
    ipHashes: readStringArray(data?.ipHashes),
  }
}

function sanitizeDeviceToken(raw: unknown): string {
  if (typeof raw !== "string") return ""
  const trimmed = raw.trim()
  return /^[a-zA-Z0-9_-]{16,128}$/.test(trimmed) ? trimmed : ""
}

/**
 * GET /api/subscription/holiday-trial
 *
 * Returns whether the signed-in student can activate the 1-month free Pro trial.
 * NEVER returns the 50-student cap, claimed count, or remaining slots.
 */
export async function GET(request: NextRequest) {
  const gate = await requireUser(request)
  if (!gate.ok) return gate.response

  const promoActive = isHolidayPromoActive()
  if (!promoActive) {
    return NextResponse.json(
      { available: false, eligible: false, alreadyClaimed: false, isPro: false, promoEndsLabel: HOLIDAY_PROMO_END_LABEL },
      { headers: NO_STORE },
    )
  }

  try {
    const db = getAdminDb()
    const [campaignSnap, userSnap] = await Promise.all([
      db.collection("settings").doc(CAMPAIGN_DOC_ID).get(),
      db.collection("users").doc(gate.uid).get(),
    ])
    const state = parseCampaignState(campaignSnap.data() as Record<string, unknown> | undefined)
    const profile = (userSnap.data() as Record<string, unknown> | undefined) ?? null
    const pro = isProUser(profile)
    const alreadyClaimed = Boolean(
      profile?.holidayTrialClaimedAt ||
        profile?.holidayTrialCampaign === HOLIDAY_PROMO_CAMPAIGN ||
        state.claimedUids.includes(gate.uid),
    )
    const hasCookie = request.cookies.get(HOLIDAY_TRIAL_COOKIE)?.value === "1"
    const ip = clientIp(request)
    const ipHash = ip && ip !== "unknown" ? sha256(`ip:${ip}`) : ""
    const ipUsed = Boolean(ipHash && state.ipHashes.includes(ipHash))
    const seatsOpen = state.claimedCount < HOLIDAY_TRIAL_MAX_SEATS

    return NextResponse.json(
      {
        available: seatsOpen && !hasCookie && !ipUsed,
        eligible: seatsOpen && !pro && !alreadyClaimed && !hasCookie && !ipUsed && !profile?.trustPassRequestId,
        alreadyClaimed,
        isPro: pro,
        trialDays: HOLIDAY_TRIAL_DAYS,
        promoEndsLabel: HOLIDAY_PROMO_END_LABEL,
      },
      { headers: NO_STORE },
    )
  } catch (error) {
    console.error("Failed to check holiday trial status:", error)
    return NextResponse.json(
      { available: false, eligible: false, alreadyClaimed: false, isPro: false, promoEndsLabel: HOLIDAY_PROMO_END_LABEL },
      { headers: NO_STORE },
    )
  }
}

/**
 * POST /api/subscription/holiday-trial
 *
 * Atomically grants 30 days of Pro access with strict anti-abuse enforcement:
 * 1. Verified Auth email required + blocks disposable email domains
 * 2. One canonical email lock (blocks Gmail dot/+alias multi-account tricks)
 * 3. Device fingerprint hash lock + 1-year HttpOnly browser cookie lock
 * 4. Network IP hash lock (prevents incognito / multi-browser farming)
 * 5. Optimistic-locked Postgres transaction enforcing the silent 50-student hard cap
 */
export async function POST(request: NextRequest) {
  const gate = await requireUser(request)
  if (!gate.ok) return gate.response

  const ip = clientIp(request)
  const limited = await enforceSharedRateLimit("holiday-trial-ip", ip, { max: 5, windowMs: 60 * 60_000 })
  if (limited) return limited

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown> | null
  const deviceToken = sanitizeDeviceToken(body?.deviceId)
  if (!deviceToken) {
    return NextResponse.json(
      { error: "Please reload the page and try activating the trial again." },
      { status: 400, headers: NO_STORE },
    )
  }

  let authEmail = ""
  let emailVerified = false
  try {
    const { data, error } = await getSupabaseAdmin().auth.admin.getUserById(gate.uid)
    if (error || !data?.user?.email) {
      return NextResponse.json(
        { error: "Could not verify your account email. Sign in again and retry." },
        { status: 403, headers: NO_STORE },
      )
    }
    authEmail = data.user.email
    emailVerified = Boolean(data.user.email_confirmed_at)
  } catch (error) {
    console.error("Holiday trial auth lookup failed:", error)
    return NextResponse.json(
      { error: "Could not verify your account right now. Please try again shortly." },
      { status: 503, headers: NO_STORE },
    )
  }

  const canonicalEmail = canonicalizeEmail(authEmail)
  const emailHash = sha256(`email:${canonicalEmail}`)
  const deviceHash = sha256(`dev:${deviceToken}`)
  const ipHash = ip && ip !== "unknown" ? sha256(`ip:${ip}`) : ""
  const hasClaimedCookie = request.cookies.get(HOLIDAY_TRIAL_COOKIE)?.value === "1"

  try {
    const db = getAdminDb()
    const campaignRef = db.collection("settings").doc(CAMPAIGN_DOC_ID)
    const userRef = db.collection("users").doc(gate.uid)

    const outcome = await db.runTransaction(async (transaction) => {
      const [campaignSnap, userSnap] = await Promise.all([
        transaction.get(campaignRef),
        transaction.get(userRef),
      ])

      if (!userSnap.exists) {
        return {
          ok: false as const,
          status: 404 as const,
          error: "Your account profile was not found. Complete setup first.",
        }
      }

      const nowMs = Date.now()
      const state = parseCampaignState(campaignSnap.data() as Record<string, unknown> | undefined)
      const profile = (userSnap.data() as Record<string, unknown> | undefined) ?? null

      const decision = evaluateHolidayTrialClaim({
        nowMs,
        uid: gate.uid,
        authEmail,
        emailVerified,
        emailHash,
        deviceHash,
        ipHash,
        hasClaimedCookie,
        profile,
        state,
      })

      if (!decision.ok) {
        return {
          ok: false as const,
          status: decision.status,
          error: decision.message,
          code: decision.code,
        }
      }

      const now = new Date(nowMs)
      const expiresAt = new Date(nowMs + HOLIDAY_TRIAL_DAYS * 24 * 60 * 60 * 1000)

      // Write campaign counter FIRST so optimistic locking aborts before touching users/{uid}
      // if two simultaneous requests race for the final slot.
      transaction.set(
        campaignRef,
        {
          campaign: HOLIDAY_PROMO_CAMPAIGN,
          claimedCount: state.claimedCount + 1,
          claimedUids: [...state.claimedUids, gate.uid],
          emailHashes: [...state.emailHashes, emailHash],
          deviceHashes: [...state.deviceHashes, deviceHash],
          ipHashes: ipHash ? [...state.ipHashes, ipHash] : [...state.ipHashes],
          updatedAt: now,
        },
        { merge: true },
      )

      transaction.update(userRef, {
        subscription: "monthly",
        proExpiresAt: expiresAt,
        holidayTrialClaimedAt: now,
        holidayTrialCampaign: HOLIDAY_PROMO_CAMPAIGN,
      })

      return {
        ok: true as const,
        expiresAt: expiresAt.toISOString(),
      }
    })

    if (!outcome.ok) {
      return NextResponse.json(
        { error: outcome.error },
        { status: outcome.status, headers: NO_STORE },
      )
    }

    const response = NextResponse.json(
      {
        granted: true,
        trialDays: HOLIDAY_TRIAL_DAYS,
        expiresAt: outcome.expiresAt,
      },
      { status: 200, headers: NO_STORE },
    )
    response.cookies.set(HOLIDAY_TRIAL_COOKIE, "1", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 365 * 24 * 60 * 60,
    })
    return response
  } catch (error) {
    console.error("Holiday trial activation failed:", error)
    return NextResponse.json(
      { error: "Could not activate the free trial right now. Please try again shortly." },
      { status: 503, headers: NO_STORE },
    )
  }
}
