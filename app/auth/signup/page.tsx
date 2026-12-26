"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import {
  auth,
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  signInWithRedirect,
} from "@/lib/auth"
import {
  ArrowRight,
  Check,
  ChevronRight,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  School,
  UserRound,
} from "lucide-react"

import { AuthDivider, AuthShell, GoogleMark } from "@/components/auth/auth-shell"
import {
  BackButton,
  ChoiceGroup,
  ChoicePill,
  DEPARTMENT_META,
  GOALS,
  IconField,
  OptionRow,
  StepRail,
  SubjectToggle,
} from "@/components/auth/wizard"
import {
  CLASS_LEVELS,
  DEPARTMENTS,
  EXAM_TYPES,
  type ClassLevel,
  type Department,
  type ExamType,
  type LearningMode,
} from "@/lib/constants"
import {
  SETUP_DRAFT_STORAGE_KEY,
  buildLearnerProfilePatch,
  getSavedSubjectLimit,
  getSelectableSubjectsForPath,
  validateLearnerSetup,
} from "@/lib/learner-profile"
import type { MockExamBoard } from "@/lib/mock-subject-catalog"
import { PASSWORD_RULES, firstUnmetPasswordRule } from "@/lib/password-rules"
import { cn } from "@/lib/utils"

type Step = "account" | "goal" | "class" | "department" | "exam" | "subjects"

const JSS_LEVELS = CLASS_LEVELS.filter((level) => level.startsWith("JSS"))
const SS_LEVELS = CLASS_LEVELS.filter((level) => level.startsWith("SS"))

const STEP_LABELS: Record<Step, string> = {
  account: "Account",
  goal: "Goal",
  class: "Class",
  department: "Department",
  exam: "Exam",
  subjects: "Subjects",
}

const HEADINGS: Record<Step, { title: string; lede: string }> = {
  account: {
    title: "Create your account",
    lede: "Free to start. No card details, and nothing renews on its own.",
  },
  goal: {
    title: "What are you here for?",
    lede: "This decides which subjects and practice we load for you.",
  },
  class: {
    title: "What class are you in?",
    lede: "So the topics match what you are being taught this term.",
  },
  department: {
    title: "Your department",
    lede: "Pick the stream your school placed you in.",
  },
  exam: {
    title: "Which exam?",
    lede: "Pick the exam or exams you are preparing for.",
  },
  subjects: {
    title: "Pick your subjects",
    lede: "Choose the subjects you actually study. You can change them later in Settings.",
  },
}

function textOf(err: unknown) {
  return err instanceof Error ? err.message : ""
}

export default function SignupPage() {
  const [mounted, setMounted] = useState(false)
  const [step, setStep] = useState<Step>("account")

  const [fullName, setFullName] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [studyEmailsEnabled, setStudyEmailsEnabled] = useState(true)
  const [showPassword, setShowPassword] = useState(false)

  const [learningMode, setLearningMode] = useState<LearningMode | "">("")
  const [classLevel, setClassLevel] = useState<ClassLevel | "">("")
  const [department, setDepartment] = useState<Department | "">("")
  const [schoolName, setSchoolName] = useState("")
  const [examType, setExamType] = useState<ExamType | "">("")
  const [examBoards, setExamBoards] = useState<MockExamBoard[]>([])
  const [juniorExitPrep, setJuniorExitPrep] = useState(false)
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([])

  const [error, setError] = useState("")
  const [signingUp, setSigningUp] = useState(false)
  const [confirmationSent, setConfirmationSent] = useState(false)
  const [emailDelivered, setEmailDelivered] = useState(true)
  const [resending, setResending] = useState(false)
  const [resendNotice, setResendNotice] = useState("")

  // Restore non-sensitive setup choices after reload (passwords are never saved).
  useEffect(() => {
    setMounted(true)
    try {
      const savedRaw = sessionStorage.getItem(SETUP_DRAFT_STORAGE_KEY)
      if (!savedRaw) return
      const saved = JSON.parse(savedRaw) as Record<string, unknown>
      if (saved.learningMode === "school" || saved.learningMode === "exam" || saved.learningMode === "self_learning") {
        setLearningMode(saved.learningMode)
      }
      if (typeof saved.classLevel === "string" && (CLASS_LEVELS as readonly string[]).includes(saved.classLevel)) {
        setClassLevel(saved.classLevel as ClassLevel)
      }
      if (typeof saved.department === "string" && (DEPARTMENTS as readonly string[]).includes(saved.department)) {
        setDepartment(saved.department as Department)
      }
      if (typeof saved.schoolName === "string") setSchoolName(saved.schoolName)
      if (typeof saved.examType === "string" && (EXAM_TYPES as readonly string[]).includes(saved.examType)) {
        setExamType(saved.examType as ExamType)
      }
      if (Array.isArray(saved.examBoards)) {
        setExamBoards(saved.examBoards.filter((b): b is MockExamBoard => b === "JAMB" || b === "WAEC" || b === "NECO"))
      }
      if (saved.juniorExitPrep === true) setJuniorExitPrep(true)
      if (Array.isArray(saved.subjects)) {
        setSelectedSubjects(saved.subjects.filter((s): s is string => typeof s === "string"))
      }
      if (typeof saved.studyEmailsEnabled === "boolean") setStudyEmailsEnabled(saved.studyEmailsEnabled)
    } catch {
      // Ignore malformed draft data.
    }
  }, [])

  useEffect(() => {
    if (!mounted) return
    try {
      sessionStorage.setItem(
        SETUP_DRAFT_STORAGE_KEY,
        JSON.stringify({
          learningMode,
          classLevel,
          department,
          schoolName,
          examType,
          examBoards,
          juniorExitPrep,
          subjects: selectedSubjects,
          studyEmailsEnabled,
        }),
      )
    } catch {
      // Storage may be disabled; keep form working in memory.
    }
  }, [mounted, learningMode, classLevel, department, schoolName, examType, examBoards, juniorExitPrep, selectedSubjects, studyEmailsEnabled])

  const isJSS = classLevel.startsWith("JSS")
  const isJSS3 = classLevel === "JSS 3"
  const isSS = classLevel.startsWith("SS")
  const isSS3 = classLevel === "SS 3"
  const jambSelected = learningMode === "exam" && examType !== "Other" && examBoards.includes("JAMB")
  const maxSubjects = getSavedSubjectLimit({
    learningMode,
    examBoards: learningMode === "exam" && examType !== "Other" ? examBoards : isSS3 ? examBoards : [],
    isPro: false,
  })

  const availableSubjects = getSelectableSubjectsForPath({ learningMode, classLevel, department })

  // Which panels this student will see, so the rail can show a real total.
  const steps: Step[] =
    learningMode === "school"
      ? isSS
        ? ["account", "goal", "class", "department", "subjects"]
        : ["account", "goal", "class", "subjects"]
      : learningMode === "exam"
        ? ["account", "goal", "exam", "subjects"]
        : ["account", "goal", "subjects"]

  const stepIndex = steps.indexOf(step) === -1 ? steps.length - 1 : steps.indexOf(step)

  const toggleSubject = (subject: string) => {
    if (jambSelected && subject === "English Language") {
      setError("English Language (Use of English) is required for JAMB.")
      return
    }
    if (selectedSubjects.includes(subject)) {
      setSelectedSubjects((prev) => prev.filter((s) => s !== subject))
      setError("")
      return
    }
    if (selectedSubjects.length >= maxSubjects) {
      setError(
        jambSelected && examBoards.length === 1
          ? "JAMB takes English Language plus 3 other subjects. Remove one first to switch."
          : `You can pick up to ${maxSubjects} subjects on this setup.`,
      )
      return
    }
    setSelectedSubjects((prev) => [...prev, subject])
    setError("")
  }

  const pickPrimaryExam = (exam: ExamType) => {
    setError("")
    setExamType(exam)
    if (exam === "Other") {
      setExamBoards([])
      return
    }
    setExamBoards([exam])
    if (exam === "JAMB") {
      setSelectedSubjects((prev) => (prev.includes("English Language") ? prev : ["English Language", ...prev]).slice(0, 4))
    }
  }

  const toggleExtraBoard = (board: MockExamBoard) => {
    setError("")
    setExamBoards((prev) => {
      const next = prev.includes(board) ? prev.filter((b) => b !== board) : [...prev, board]
      if (next.length === 0) return prev
      if (next.includes("JAMB")) {
        setSelectedSubjects((current) => (current.includes("English Language") ? current : ["English Language", ...current]))
      }
      return next
    })
  }

  const toggleSS3Board = (board: "WAEC" | "NECO") => {
    setExamBoards((prev) => (prev.includes(board) ? prev.filter((b) => b !== board) : [...prev, board]))
  }

  const handleNextFromAccount = (e: React.FormEvent) => {
    e.preventDefault()
    setError("")
    if (!fullName.trim()) {
      setError("Enter your name so we know what to call you.")
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("Enter a valid email address you can open.")
      return
    }
    const unmet = firstUnmetPasswordRule(password)
    if (unmet) {
      setError(`Your password still needs ${unmet.toLowerCase()}.`)
      return
    }
    if (password !== confirmPassword) {
      setError("Those two passwords don't match.")
      return
    }
    setStep("goal")
  }

  const handleNextFromGoal = () => {
    if (!learningMode) {
      setError("Pick what you are here for first.")
      return
    }
    setError("")
    if (learningMode !== "school") {
      setJuniorExitPrep(false)
    }
    setExamBoards([])
    setSelectedSubjects([])
    setStep(learningMode === "school" ? "class" : learningMode === "exam" ? "exam" : "subjects")
  }

  const handleNextFromClass = () => {
    if (!classLevel) {
      setError("Pick your class level first.")
      return
    }
    setError("")
    setDepartment("")
    if (classLevel !== "JSS 3") setJuniorExitPrep(false)
    if (classLevel !== "SS 3") setExamBoards([])
    setSelectedSubjects([])
    setStep(isSS ? "department" : "subjects")
  }

  const handleNextFromDepartment = () => {
    if (!department) {
      setError("Pick your department first.")
      return
    }
    setError("")
    setSelectedSubjects([])
    setStep("subjects")
  }

  const handleNextFromExam = () => {
    if (!examType || (examType !== "Other" && examBoards.length === 0)) {
      setError("Pick the exam you are sitting first.")
      return
    }
    setError("")
    if (examBoards.includes("JAMB")) {
      setSelectedSubjects((prev) => (prev.includes("English Language") ? prev : ["English Language", ...prev]))
    }
    setStep("subjects")
  }

  const backFromSubjects = () => {
    setError("")
    if (learningMode === "school") setStep(isSS ? "department" : "class")
    else if (learningMode === "exam") setStep("exam")
    else setStep("goal")
  }

  const handleFinalSignup = async () => {
    const draft = {
      learningMode,
      classLevel,
      department,
      schoolName,
      examType,
      examBoards,
      juniorExitPrep,
      subjects: selectedSubjects,
      studyEmailsEnabled,
    }
    const check = validateLearnerSetup(draft)
    if (!check.ok) {
      setError(check.message)
      return
    }
    setError("")
    setSigningUp(true)
    try {
      const setup = buildLearnerProfilePatch(draft)
      const result = await createUserWithEmailAndPassword(auth, email.trim(), password, fullName, setup)
      try {
        sessionStorage.removeItem(SETUP_DRAFT_STORAGE_KEY)
      } catch {
        // Ignore storage error.
      }
      setEmailDelivered(result.confirmationSent)
      setConfirmationSent(true)
    } catch (err) {
      setError(textOf(err) || "Could not create your account. Please try again.")
      const field = typeof err === "object" && err !== null && "field" in err ? err.field : null
      if (field === "email" || field === "password" || field === "name") setStep("account")
      else if (field === "setup") setStep("subjects")
    } finally {
      setSigningUp(false)
    }
  }

  const resendConfirmation = async () => {
    setResendNotice("")
    setResending(true)
    try {
      const response = await fetch("/api/auth/verify-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(result?.error || "Could not resend the email.")
      setEmailDelivered(true)
      setResendNotice("A new link is on its way. Check your inbox and spam folder.")
    } catch (err) {
      setResendNotice(textOf(err) || "Could not resend the email. Please try again.")
    } finally {
      setResending(false)
    }
  }

  /**
   * Supabase's Google sign-in is a full-page redirect, so everything this used to
   * do inline afterwards now happens elsewhere: the profile row is created by the
   * `handle_new_user` trigger, and /auth/callback sends a first-time account to
   * onboarding (which is where the welcome email is sent from).
   */
  const handleGoogleSignUp = async () => {
    setError("")
    try {
      await signInWithRedirect(auth, new GoogleAuthProvider())
    } catch (err) {
      setError(`Couldn't sign up with Google. ${textOf(err)}`.trim())
    }
  }

  // The wizard keeps everything in local state, so there is nothing worth
  // rendering on the server — a flash of step one would only be misleading.
  if (!mounted) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-accent" aria-hidden="true" />
        <span className="sr-only">Loading</span>
      </div>
    )
  }

  if (confirmationSent) return <AuthShell title="Check your email" lede={emailDelivered ? `We sent a confirmation link to ${email.trim()}. Open it to activate your account.` : `Your account was created, but we could not deliver the confirmation email to ${email.trim()}. Request a new link below.`}>
    <div className="space-y-5">
      <div className="rounded-2xl border border-hairline bg-surface-sunken p-5 text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent/10 text-accent"><Mail className="h-6 w-6" aria-hidden="true" /></div>
        <p className="text-body-sm font-semibold text-foreground">Your learning path is saved.</p>
        <p className="mt-1 text-body-sm text-muted">Check your inbox and spam folder. The link works once.</p>
      </div>
      {resendNotice && <p role="status" className="text-body-sm text-muted">{resendNotice}</p>}
      <button type="button" onClick={resendConfirmation} disabled={resending} className="btn-primary btn-lg btn-block">
        {resending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
        {resending ? "Sending…" : "Resend confirmation email"}
      </button>
      <Link href="/auth/login" className="btn-secondary btn-lg btn-block">Go to sign in <ArrowRight className="h-4 w-4" /></Link>
    </div>
  </AuthShell>

  const heading = HEADINGS[step]

  return (
    <AuthShell
      wide
      eyebrow={<StepRail labels={steps.map((s) => STEP_LABELS[s])} index={stepIndex} />}
      title={heading.title}
      lede={heading.lede}
      footer={
        <>
          By creating an account you agree to our{" "}
          <Link href="/legal/terms" className="link-inline">
            Terms of Service
          </Link>{" "}
          and{" "}
          <Link href="/legal/privacy" className="link-inline">
            Privacy Policy
          </Link>
          .
        </>
      }
    >
      {error && (
        <p
          role="alert"
          className="mb-5 rounded-lg border border-danger/35 bg-danger/10 px-4 py-3 text-body-sm font-medium text-danger"
        >
          {error}
        </p>
      )}

      {/* Wizard step changes replace the page heading silently; announce them. */}
      <p className="sr-only" role="status" aria-live="polite">
        Step {stepIndex + 1} of {steps.length}: {heading.title}. {heading.lede}
      </p>

      {step === "account" && (
        <div className="animate-fade-in">
          <form onSubmit={handleNextFromAccount} className="space-y-5" noValidate>
            <IconField id="fullName" label="Full name" icon={UserRound}>
              <input
                id="fullName"
                type="text"
                name="name"
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                placeholder="Chidi Okonkwo"
                className="input-premium pl-10"
              />
            </IconField>

            <IconField id="email" label="Email address" icon={Mail}>
              <input
                id="email"
                type="email"
                name="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                placeholder="name@example.com"
                className="input-premium pl-10"
              />
            </IconField>

            <IconField id="password" label="Password" icon={Lock}>
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                name="new-password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
                placeholder="6+ characters · 1 uppercase · 1 number · 1 symbol"
                className="input-premium pl-10 pr-11"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-2 text-subtle transition-colors hover:text-foreground"
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
              >
                {showPassword ? (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </IconField>

            <ul className="space-y-1.5" aria-label="Password requirements" aria-live="polite">
              {PASSWORD_RULES.map((rule) => {
                const met = rule.test(password)
                return <li key={rule.label} className="flex items-center gap-2 text-caption">
                  <span className={cn("flex h-4 w-4 shrink-0 items-center justify-center rounded-full border", met ? "border-success/40 bg-success/15 text-success" : "border-hairline")}>{met && <Check className="h-2.5 w-2.5" aria-hidden="true" />}</span>
                  <span className={met ? "font-medium text-success" : "text-muted"}>{rule.label}</span>
                  <span className="sr-only">{met ? " — met" : " — not met"}</span>
                </li>
              })}
            </ul>

            <IconField id="confirmPassword" label="Confirm password" icon={Lock}>
              <input
                id="confirmPassword"
                type={showPassword ? "text" : "password"}
                name="confirm-password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                placeholder="Repeat your password"
                className="input-premium pl-10"
              />
            </IconField>

            <label className="flex items-start gap-3 rounded-lg border border-hairline p-3 text-body-sm text-muted">
              <input type="checkbox" checked={studyEmailsEnabled} onChange={(event) => setStudyEmailsEnabled(event.target.checked)} className="mt-1" />
              <span>Send me study reminders and learning tips by email. I can turn these off anytime in Settings. Account and plan expiry emails still arrive.</span>
            </label>

            <button type="submit" className="btn-primary btn-lg btn-block">
              Continue
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>

          <AuthDivider label="or continue with" />

          <button
            type="button"
            onClick={handleGoogleSignUp}
            className="btn-secondary btn-lg btn-block"
          >
            <GoogleMark className="h-4 w-4" />
            Google
          </button>

          <p className="mt-7 text-center text-body-sm text-muted">
            Already have an account?{" "}
            <Link href="/auth/login" className="link-inline inline-flex items-center gap-1">
              Sign in
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </p>
        </div>
      )}

      {step === "goal" && (
        <div className="animate-fade-in">
          <ChoiceGroup legend="What are you here for?">
            <div className="space-y-3">
              {GOALS.map((goal) => (
                <OptionRow
                  key={goal.id}
                  active={learningMode === goal.id}
                  onClick={() => setLearningMode(goal.id)}
                  icon={goal.icon}
                  title={goal.title}
                  desc={goal.desc}
                />
              ))}
            </div>
          </ChoiceGroup>
          <div className="mt-7 flex gap-3">
            <BackButton onClick={() => setStep("account")} />
            <button type="button" onClick={handleNextFromGoal} className="btn-primary btn-lg flex-1">
              Continue
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {step === "class" && (
        <div className="animate-fade-in space-y-6">
          <IconField id="schoolName" label="School name (optional)" icon={School}>
            <input
              id="schoolName"
              type="text"
              value={schoolName}
              onChange={(e) => setSchoolName(e.target.value)}
              placeholder="e.g. King's College"
              className="input-premium pl-10"
            />
          </IconField>

          <ChoiceGroup legend="Junior secondary" legendClassName="mb-2.5 text-overline uppercase text-subtle">
            <div className="grid grid-cols-3 gap-2.5">
              {JSS_LEVELS.map((level) => (
                <ChoicePill
                  key={level}
                  radio
                  active={classLevel === level}
                  onClick={() => setClassLevel(level)}
                >
                  {level}
                </ChoicePill>
              ))}
            </div>
          </ChoiceGroup>

          <ChoiceGroup legend="Senior secondary" legendClassName="mb-2.5 text-overline uppercase text-subtle">
            <div className="grid grid-cols-3 gap-2.5">
              {SS_LEVELS.map((level) => (
                <ChoicePill
                  key={level}
                  radio
                  active={classLevel === level}
                  onClick={() => setClassLevel(level)}
                >
                  {level}
                </ChoicePill>
              ))}
            </div>
          </ChoiceGroup>

          {isJSS3 && (
            <label className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-lg border border-hairline bg-surface-sunken p-3 text-body-sm text-foreground">
              <input
                type="checkbox"
                checked={juniorExitPrep}
                onChange={(event) => setJuniorExitPrep(event.target.checked)}
                className="mt-1 h-4 w-4 shrink-0 accent-brand-600"
              />
              <span>
                <strong className="font-semibold">Are you preparing for BECE / Junior WAEC?</strong>
                <span className="mt-0.5 block text-caption text-muted">
                  You will keep JSS 3 lessons and practice. Senior mocks stay hidden.
                </span>
              </span>
            </label>
          )}

          {isSS3 && (
            <ChoiceGroup
              legend="Exams you are sitting (optional)"
              description="Pick WAEC, NECO, both, or leave unchecked for class lessons only."
            >
              <div className="grid grid-cols-2 gap-2.5">
                {(["WAEC", "NECO"] as const).map((board) => (
                  <ChoicePill
                    key={board}
                    active={examBoards.includes(board)}
                    onClick={() => toggleSS3Board(board)}
                  >
                    {board}
                  </ChoicePill>
                ))}
              </div>
            </ChoiceGroup>
          )}

          <div className="flex gap-3 pt-1">
            <BackButton onClick={() => setStep("goal")} />
            <button type="button" onClick={handleNextFromClass} className="btn-primary btn-lg min-h-[44px] flex-1">
              Continue
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {step === "department" && (
        <div className="animate-fade-in">
          <div className="space-y-3">
            {DEPARTMENTS.map((dept) => (
              <OptionRow
                key={dept}
                active={department === dept}
                onClick={() => setDepartment(dept)}
                icon={DEPARTMENT_META[dept].icon}
                title={dept}
                desc={DEPARTMENT_META[dept].desc}
              />
            ))}
          </div>
          <div className="mt-7 flex gap-3">
            <BackButton onClick={() => setStep("class")} />
            <button
              type="button"
              onClick={handleNextFromDepartment}
              className="btn-primary btn-lg min-h-[44px] flex-1"
            >
              Continue
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {step === "exam" && (
        <div className="animate-fade-in space-y-5">
          <ChoiceGroup legend="Which exam are you sitting?" legendClassName="sr-only">
            <div className="grid grid-cols-2 gap-2.5">
              {EXAM_TYPES.map((exam) => (
                <ChoicePill key={exam} radio active={examType === exam} onClick={() => pickPrimaryExam(exam)}>
                  {exam}
                </ChoicePill>
              ))}
            </div>
          </ChoiceGroup>

          {examType && examType !== "Other" && (
            <ChoiceGroup legend="Also sitting another exam? (optional)">
              <div className="grid grid-cols-2 gap-2.5">
                {(examType === "JAMB" ? (["WAEC", "NECO"] as const) : examType === "WAEC" ? (["JAMB", "NECO"] as const) : (["JAMB", "WAEC"] as const)).map((board) => (
                  <ChoicePill
                    key={board}
                    active={examBoards.includes(board)}
                    onClick={() => toggleExtraBoard(board)}
                  >
                    Also {board}
                  </ChoicePill>
                ))}
              </div>
            </ChoiceGroup>
          )}

          <div className="mt-7 flex gap-3">
            <BackButton onClick={() => setStep("goal")} />
            <button type="button" onClick={handleNextFromExam} className="btn-primary btn-lg min-h-[44px] flex-1">
              Continue
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {step === "subjects" && (
        <div className="animate-fade-in">
          <div className="mb-3 flex items-center justify-between gap-3">
            <p className="text-overline uppercase text-subtle">
              {selectedSubjects.length} of {maxSubjects} chosen
            </p>
            {learningMode === "school" && isSS && department && (
              <span className="badge-neutral">{department}</span>
            )}
          </div>

          {jambSelected && (
            <p className="mb-3 text-caption text-muted">
              English Language is required for JAMB.{" "}
              {examBoards.length === 1 ? "Pick 3 more subjects." : "Pick at least 3 more subjects."}
            </p>
          )}

          <ChoiceGroup legend="Choose your subjects" legendClassName="sr-only">
            <div className="grid max-h-72 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
              {availableSubjects.map((subject) => (
                <SubjectToggle
                  key={subject}
                  selected={selectedSubjects.includes(subject)}
                  onClick={() => toggleSubject(subject)}
                  label={jambSelected && subject === "English Language" ? "English Language (required)" : subject}
                />
              ))}
            </div>
          </ChoiceGroup>

          <div className="mt-7 flex gap-3">
            <BackButton onClick={backFromSubjects} />
            <button
              type="button"
              onClick={handleFinalSignup}
              disabled={signingUp}
              className="btn-primary btn-lg min-h-[44px] flex-1"
            >
              {signingUp && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {signingUp ? "Creating your account…" : "Create account"}
            </button>
          </div>
        </div>
      )}
    </AuthShell>
  )
}
