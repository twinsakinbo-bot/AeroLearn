import { createHash } from "node:crypto"
import { NextResponse } from "next/server"

import { CLASS_LEVELS, DEPARTMENTS, EXAM_TYPES, SUBJECTS } from "@/lib/constants"
import { getAdminDb } from "@/lib/db-admin"
import { canonicalizeEmail, isDisposableEmailDomain } from "@/lib/email-canonical"
import { getSavedSubjectLimit } from "@/lib/learner-profile"
import { MOCK_EXAM_BOARDS, type MockExamBoard } from "@/lib/mock-subject-catalog"
import { firstUnmetPasswordRule } from "@/lib/password-rules"
import { clientIp } from "@/lib/rate-limit"
import { enforceSharedRateLimit } from "@/lib/shared-rate-limit"
import { getSupabaseAdmin } from "@/lib/supabase/admin"
import { siteUrl } from "@/lib/site"
import { sendVerificationEmail } from "@/lib/verification-email"
import { signupFailure } from "@/lib/signup-errors"

function canonicalEmailLockId(email: string): string {
  const hash = createHash("sha256").update(canonicalizeEmail(email)).digest("hex").slice(0, 40)
  return `email-acct-${hash}`
}

export async function POST(request: Request) {
  const limited = await enforceSharedRateLimit("email-signup-ip", clientIp(request), { max: 5, windowMs: 15 * 60_000 })
  if (limited) return limited

  const body = await request.json().catch(() => null)
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : ""
  const password = typeof body?.password === "string" ? body.password : ""
  const fullName = typeof body?.fullName === "string" ? body.fullName.trim().slice(0, 100) : ""
  const rawSetup = body?.setup

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return NextResponse.json({ error: "Enter a valid email address you can open.", field: "email" }, { status: 400 })
  }
  if (isDisposableEmailDomain(email)) {
    return NextResponse.json(
      { error: "Use a permanent personal email address. Temporary or disposable emails are not allowed.", field: "email" },
      { status: 400 },
    )
  }
  const canonical = canonicalizeEmail(email)
  const emailLimited = await enforceSharedRateLimit("email-signup-address", canonical, { max: 3, windowMs: 15 * 60_000 })
  if (emailLimited) return emailLimited
  if (!fullName) return NextResponse.json({ error: "Enter your name.", field: "name" }, { status: 400 })
  const unmet = firstUnmetPasswordRule(password)
  if (unmet) return NextResponse.json({ error: `Your password still needs ${unmet.toLowerCase()}.`, field: "password" }, { status: 400 })
  if (!rawSetup || typeof rawSetup !== "object" || !Array.isArray(rawSetup.subjects) || rawSetup.subjects.length === 0) {
    return NextResponse.json({ error: "Pick at least one subject.", field: "setup" }, { status: 400 })
  }
  const mode = ["school", "exam", "self_learning"].includes(rawSetup.learningMode) ? rawSetup.learningMode : null
  const classLevel = CLASS_LEVELS.find((level) => level === rawSetup.classLevel) ?? ""
  const examType = EXAM_TYPES.find((item) => item === rawSetup.examType) ?? ""
  const rawBoards: MockExamBoard[] = Array.isArray(rawSetup.examBoards)
    ? Array.from(
        new Set<MockExamBoard>(
          rawSetup.examBoards.filter(
            (item: unknown): item is MockExamBoard =>
              typeof item === "string" && (MOCK_EXAM_BOARDS as readonly string[]).includes(item),
          ),
        ),
      )
    : []
  const examBoards: MockExamBoard[] =
    mode === "exam"
      ? examType === "Other"
        ? []
        : rawBoards.length > 0
          ? rawBoards
          : (MOCK_EXAM_BOARDS as readonly string[]).includes(examType)
            ? [examType as MockExamBoard]
            : []
      : mode === "school" && classLevel === "SS 3"
        ? rawBoards.filter((b): b is "WAEC" | "NECO" => b === "WAEC" || b === "NECO")
        : []
  const maxSubjects = getSavedSubjectLimit({ learningMode: mode, examBoards, isPro: false })
  const subjects = [...new Set(rawSetup.subjects.filter((item: unknown) => typeof item === "string" && SUBJECTS.includes(item as typeof SUBJECTS[number])))]
  if (!mode || !subjects.length || subjects.length > maxSubjects) {
    return NextResponse.json({ error: "Check your goal and subject choices.", field: "setup" }, { status: 400 })
  }
  const setup = {
    learningMode: mode,
    schoolName: typeof rawSetup.schoolName === "string" ? rawSetup.schoolName.trim().slice(0, 100) : "",
    classLevel,
    department: DEPARTMENTS.find((item) => item === rawSetup.department) ?? "",
    examType: examType || (examBoards[0] ?? ""),
    examBoards,
    juniorExitPrep: mode === "school" && classLevel === "JSS 3" && rawSetup.juniorExitPrep === true,
    subjects,
    studyEmailsEnabled: rawSetup.studyEmailsEnabled !== false,
  }
  if (!process.env.RESEND_API_KEY) {
    return NextResponse.json({ error: "Email service is unavailable. Try again later." }, { status: 503 })
  }

  // Enforce strict one-canonical-email-per-account (blocks dot/+alias duplicates like a.b+2@gmail.com).
  const db = getAdminDb()
  const lockRef = db.collection("settings").doc(canonicalEmailLockId(canonical))
  try {
    const existingLock = await lockRef.get()
    if (existingLock.exists) {
      const existingUid = String(existingLock.data()?.uid ?? "")
      if (existingUid) {
        const { data: authCheck } = await getSupabaseAdmin().auth.admin.getUserById(existingUid)
        if (authCheck?.user) {
          return NextResponse.json(
            { error: "An account already uses this email. Sign in instead, or reset your password.", field: "email" },
            { status: 409 },
          )
        }
      }
    }
    // Also check existing user profiles for legacy accounts created before canonical locks existed.
    const existingUsers = await db.collection("users").get()
    const duplicate = existingUsers.docs.find((row) => {
      const rowEmail = typeof row.data()?.email === "string" ? row.data()!.email : ""
      return rowEmail && canonicalizeEmail(rowEmail) === canonical
    })
    if (duplicate) {
      await lockRef.set({ uid: duplicate.id, updatedAt: new Date() }, { merge: true }).catch(() => {})
      return NextResponse.json(
        { error: "An account already uses this email. Sign in instead, or reset your password.", field: "email" },
        { status: 409 },
      )
    }
  } catch (lockError) {
    console.warn("Canonical email pre-check warning:", lockError)
  }

  try {
    // generateLink creates the unconfirmed account and its one-time signup token
    // without dispatching Supabase's default email. Resend sends the sole message.
    const { data, error } = await getSupabaseAdmin().auth.admin.generateLink({
      type: "signup",
      email,
      password,
      options: { data: { full_name: fullName, aerolearn_setup: setup } },
    })
    if (error || !data.properties?.hashed_token) {
      const code = error?.code?.toLowerCase() ?? ""
      const detail = error?.message.toLowerCase() ?? ""
      if (code.includes("rate_limit") || error?.status === 429 || detail.includes("rate limit")) {
        return NextResponse.json({ error: signupFailure({ code: "rate_limit" }).message }, { status: 429, headers: { "Retry-After": "60" } })
      }
      if (detail.includes("already") || detail.includes("registered") || detail.includes("exists")) {
        return NextResponse.json({ error: "An account already uses this email. Sign in instead, or reset your password.", field: "email" }, { status: 409 })
      }
      if (code.includes("email_address_invalid") || detail.includes("email address") && detail.includes("invalid")) {
        return NextResponse.json({ error: "Use a real email address you can open. Temporary or test addresses may be rejected.", field: "email" }, { status: 400 })
      }
      if (detail.includes("password")) {
        return NextResponse.json({ error: "Use at least 6 characters with uppercase and lowercase letters, a number, and a special character.", field: "password" }, { status: 400 })
      }
      console.error("Signup link generation failed:", error)
      return NextResponse.json({ error: "Could not create your account. Please try again." }, { status: 500 })
    }

    if (data.user?.id) {
      await lockRef.set({ uid: data.user.id, createdAt: new Date() }, { merge: true }).catch(() => {})
    }

    const link = siteUrl(`/auth/action?mode=verifyEmail&kind=email&oobCode=${encodeURIComponent(data.properties.hashed_token)}`)
    try {
      await sendVerificationEmail(email, link)
      return NextResponse.json({ confirmationSent: true })
    } catch (mailError) {
      console.error("Signup confirmation email failed:", mailError)
      // The account exists. Let the student request another link rather than
      // retrying account creation and receiving an "already registered" error.
      return NextResponse.json({ confirmationSent: false })
    }
  } catch (error) {
    console.error("Signup failed:", error)
    return NextResponse.json({ error: "Could not create your account. Please try again." }, { status: 500 })
  }
}
