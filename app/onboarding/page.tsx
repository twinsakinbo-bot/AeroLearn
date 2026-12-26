"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { auth, onAuthStateChanged, type User } from "@/lib/auth"
import { db, doc, getDoc, updateDoc } from "@/lib/db"
import { ChevronRight, Loader2, School } from "lucide-react"

import { AuthShell } from "@/components/auth/auth-shell"
import {
  BackButton,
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
  normalizeLearnerProfile,
  validateLearnerSetup,
} from "@/lib/learner-profile"
import type { MockExamBoard } from "@/lib/mock-subject-catalog"
import { isProUser } from "@/lib/subscription"
import { getSupabase } from "@/lib/supabase/client"
import { needsLearningSetup } from "@/lib/onboarding"

type Step = "goal" | "class" | "department" | "exam" | "subjects" | "review"

const JSS_LEVELS = CLASS_LEVELS.filter((level) => level.startsWith("JSS"))
const SS_LEVELS = CLASS_LEVELS.filter((level) => level.startsWith("SS"))

const STEP_LABELS: Record<Step, string> = {
  goal: "Goal",
  class: "Class",
  department: "Department",
  exam: "Exam",
  subjects: "Subjects",
  review: "Review",
}

function headingFor(step: Step, limitSentence: string) {
  switch (step) {
    case "goal":
      return {
        title: "What are you here for?",
        lede: "This decides which subjects and practice we load for you.",
      }
    case "class":
      return {
        title: "What class are you in?",
        lede: "So the topics match what you are being taught this term.",
      }
    case "department":
      return { title: "Your department", lede: "Pick the stream your school placed you in." }
    case "exam":
      return { title: "Which exam?", lede: "Pick the exam or exams you are preparing for." }
    case "subjects":
      return { title: "Pick your subjects", lede: limitSentence }
    case "review":
      return {
        title: "Ready when you are",
        lede: "Check your choices — you can change them anytime in Settings.",
      }
  }
}

async function sendWelcomeEmail(user: User, name: string) {
  try {
    const idToken = await user.getIdToken()
    await fetch("/api/onboarding/welcome", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
      body: JSON.stringify({ email: user.email, name }),
    })
  } catch (err) {
    console.error("Welcome email failed to send", err)
  }
}

function Spinner() {
  return (
    <div className="flex min-h-screen items-center justify-center">
      <Loader2 className="h-6 w-6 animate-spin text-accent" aria-hidden="true" />
      <span className="sr-only">Loading your setup</span>
    </div>
  )
}

function SummaryRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-3">
      <dt className="shrink-0 text-caption text-muted">{label}</dt>
      <dd className="flex flex-wrap justify-end gap-1.5 text-right text-body-sm font-semibold text-foreground">
        {children}
      </dd>
    </div>
  )
}

export default function OnboardingPage() {
  const router = useRouter()

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const [step, setStep] = useState<Step>("goal")

  const [userProfile, setUserProfile] = useState<Record<string, unknown> | null>(null)
  const [learningMode, setLearningMode] = useState<LearningMode | "">("")
  const [classLevel, setClassLevel] = useState<ClassLevel | "">("")
  const [department, setDepartment] = useState<Department | "">("")
  const [schoolName, setSchoolName] = useState("")
  const [examType, setExamType] = useState<ExamType | "">("")
  const [examBoards, setExamBoards] = useState<MockExamBoard[]>([])
  const [juniorExitPrep, setJuniorExitPrep] = useState(false)
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([])
  const [studyEmailsEnabled, setStudyEmailsEnabled] = useState(true)

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        router.replace("/auth/login")
        return
      }
      try {
        const snap = await getDoc(doc(db, "users", user.uid))
        if (snap.exists()) {
          const data = snap.data()
          setUserProfile(data)
          if (!needsLearningSetup(data)) {
            router.replace("/app")
            return
          }
        }
        const { data: authData } = await getSupabase().auth.getUser()
        const rawSetup = authData.user?.user_metadata?.aerolearn_setup as Record<string, unknown> | undefined
        if (rawSetup) {
          const normalized = normalizeLearnerProfile(rawSetup)
          if (normalized.learningMode && normalized.subjects.length > 0) {
            if ((normalized.learningMode !== "school" || normalized.classLevel) && (normalized.learningMode !== "exam" || normalized.examType || normalized.examBoards.length > 0)) {
              setLearningMode(normalized.learningMode)
              setClassLevel(normalized.classLevel ?? "")
              setDepartment(normalized.department ?? "")
              setSchoolName(normalized.schoolName)
              setExamType(normalized.examType ?? "")
              setExamBoards([...normalized.examBoards])
              setJuniorExitPrep(normalized.juniorExitPrep)
              setSelectedSubjects([...normalized.subjects])
              setStudyEmailsEnabled(rawSetup.studyEmailsEnabled !== false)
              setStep("review")
              return
            }
          }
        }
        // Fallback: restore non-sensitive choices from this browser session across reload.
        try {
          const draftRaw = sessionStorage.getItem(SETUP_DRAFT_STORAGE_KEY)
          if (draftRaw) {
            const parsed = normalizeLearnerProfile(JSON.parse(draftRaw) as Record<string, unknown>)
            if (parsed.learningMode) setLearningMode(parsed.learningMode)
            if (parsed.classLevel) setClassLevel(parsed.classLevel)
            if (parsed.department) setDepartment(parsed.department)
            if (parsed.schoolName) setSchoolName(parsed.schoolName)
            if (parsed.examType) setExamType(parsed.examType)
            if (parsed.examBoards.length > 0) setExamBoards([...parsed.examBoards])
            setJuniorExitPrep(parsed.juniorExitPrep)
            if (parsed.subjects.length > 0) setSelectedSubjects([...parsed.subjects])
          }
        } catch {
          // Ignore invalid draft.
        }
      } catch (err) {
        console.error("Failed to check onboarding status:", err)
      } finally {
        setLoading(false)
      }
    })
    return () => unsubscribe()
  }, [router])

  useEffect(() => {
    if (loading) return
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
      // Ignore storage error.
    }
  }, [loading, learningMode, classLevel, department, schoolName, examType, examBoards, juniorExitPrep, selectedSubjects, studyEmailsEnabled])

  const isJSS = classLevel.startsWith("JSS")
  const isJSS3 = classLevel === "JSS 3"
  const isSS = classLevel.startsWith("SS")
  const isSS3 = classLevel === "SS 3"
  const pro = isProUser(userProfile)
  const jambSelected = learningMode === "exam" && examType !== "Other" && examBoards.includes("JAMB")

  const limit = getSavedSubjectLimit({
    learningMode,
    examBoards: learningMode === "exam" && examType !== "Other" ? examBoards : isSS3 ? examBoards : [],
    isPro: pro,
  })
  const capped = Number.isFinite(limit)
  const limitSentence = jambSelected
    ? "English Language is required for JAMB. Pick your other subjects below."
    : capped
      ? `Choose up to ${limit} subjects. You can change them later in Settings.`
      : "Choose as many as you like. You can change them later in Settings."

  const availableSubjects = getSelectableSubjectsForPath({ learningMode, classLevel, department })

  const steps: Step[] =
    learningMode === "school"
      ? isSS
        ? ["goal", "class", "department", "subjects", "review"]
        : ["goal", "class", "subjects", "review"]
      : learningMode === "exam"
        ? ["goal", "exam", "subjects", "review"]
        : ["goal", "subjects", "review"]

  const stepIndex = steps.indexOf(step) === -1 ? steps.length - 1 : steps.indexOf(step)

  const pickGoal = (mode: LearningMode) => {
    if (mode !== learningMode) {
      setSelectedSubjects([])
      setExamBoards([])
      setJuniorExitPrep(false)
    }
    setLearningMode(mode)
    setError("")
  }

  const pickClassLevel = (level: ClassLevel) => {
    if (level.startsWith("SS") !== isSS) {
      setDepartment("")
      setSelectedSubjects([])
    }
    if (level !== "JSS 3") setJuniorExitPrep(false)
    if (level !== "SS 3") setExamBoards([])
    setClassLevel(level)
    setError("")
  }

  const pickDepartment = (dept: Department) => {
    if (dept !== department) setSelectedSubjects([])
    setDepartment(dept)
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
      setSelectedSubjects((prev) =>
        (prev.includes("English Language") ? prev : ["English Language", ...prev]).slice(0, pro ? Infinity : 4),
      )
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
    if (selectedSubjects.length >= limit) {
      setError(
        jambSelected && examBoards.length === 1
          ? "JAMB takes English Language plus 3 other subjects. Remove one first to switch."
          : `You can pick up to ${limit} subjects on this setup.`,
      )
      return
    }
    setSelectedSubjects((prev) => [...prev, subject])
    setError("")
  }

  const handleNextFromGoal = () => {
    if (!learningMode) {
      setError("Pick one to carry on.")
      return
    }
    setStep(learningMode === "school" ? "class" : learningMode === "exam" ? "exam" : "subjects")
  }

  const handleNextFromClass = () => {
    if (!classLevel) {
      setError("Choose your class first.")
      return
    }
    setStep(isSS ? "department" : "subjects")
  }

  const handleNextFromDepartment = () => {
    if (!department) {
      setError("Choose the department you are in.")
      return
    }
    setStep("subjects")
  }

  const handleNextFromExam = () => {
    if (!examType || (examType !== "Other" && examBoards.length === 0)) {
      setError("Choose the exam you are sitting.")
      return
    }
    if (examBoards.includes("JAMB")) {
      setSelectedSubjects((prev) => (prev.includes("English Language") ? prev : ["English Language", ...prev]))
    }
    setStep("subjects")
  }

  const handleNextFromSubjects = () => {
    const check = validateLearnerSetup(
      {
        learningMode,
        classLevel,
        department,
        schoolName,
        examType,
        examBoards,
        juniorExitPrep,
        subjects: selectedSubjects,
        studyEmailsEnabled,
      },
      { isPro: pro },
    )
    if (!check.ok) {
      setError(check.message)
      return
    }
    setError("")
    setStep("review")
  }

  const backFromSubjects = () => {
    if (learningMode === "school") {
      setStep(isSS ? "department" : "class")
    } else if (learningMode === "exam") {
      setStep("exam")
    } else {
      setStep("goal")
    }
  }

  const handleComplete = async () => {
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
    const check = validateLearnerSetup(draft, { isPro: pro })
    if (!check.ok) {
      setError(check.message)
      return
    }
    const user = auth.currentUser
    if (!user) {
      setError("Your session has expired. Sign in again to finish setting up.")
      return
    }
    setError("")
    setSaving(true)
    try {
      await updateDoc(doc(db, "users", user.uid), {
        ...buildLearnerProfilePatch(draft),
        onboardingCompleted: true,
        updatedAt: new Date(),
      })
      try {
        sessionStorage.removeItem(SETUP_DRAFT_STORAGE_KEY)
      } catch {
        // Ignore storage error.
      }
      /* Fire-and-forget: the profile is already saved and the student should
         reach the app even if the email API is slow or down. */
      void sendWelcomeEmail(user, user.displayName || "Student")
      router.replace("/app")
    } catch (err) {
      console.error("Failed to save onboarding:", err)
      setError("Couldn't save your setup. Check your connection and try again.")
      setSaving(false)
    }
  }

  if (loading) return <Spinner />

  const heading = headingFor(step, limitSentence)
  const extraBoardOptions: readonly MockExamBoard[] =
    examType === "JAMB"
      ? ["WAEC", "NECO"]
      : examType === "WAEC"
        ? ["JAMB", "NECO"]
        : examType === "NECO"
          ? ["JAMB", "WAEC"]
          : []

  return (
    <AuthShell
      wide
      eyebrow={<StepRail labels={steps.map((s) => STEP_LABELS[s])} index={stepIndex} />}
      title={heading.title}
      lede={heading.lede}
    >
      {error && (
        <p
          role="alert"
          className="mb-5 rounded-lg border border-danger/35 bg-danger/10 px-4 py-3 text-body-sm font-medium text-danger"
        >
          {error}
        </p>
      )}

      {step === "goal" && (
        <div className="animate-fade-in">
          <div className="space-y-3">
            {GOALS.map((goal) => (
              <OptionRow
                key={goal.id}
                active={learningMode === goal.id}
                onClick={() => pickGoal(goal.id)}
                icon={goal.icon}
                title={goal.title}
                desc={goal.desc}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={handleNextFromGoal}
            className="btn-primary btn-lg btn-block mt-7 min-h-[44px]"
          >
            Continue
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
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
          <p className="field-hint -mt-4">
            Only used to help you find classmates in Community. Leave it blank if you would rather
            not say.
          </p>

          <div>
            <p className="mb-2.5 text-overline uppercase text-subtle">Junior secondary</p>
            <div className="grid grid-cols-3 gap-2.5">
              {JSS_LEVELS.map((level) => (
                <ChoicePill
                  key={level}
                  active={classLevel === level}
                  onClick={() => pickClassLevel(level)}
                >
                  {level}
                </ChoicePill>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2.5 text-overline uppercase text-subtle">Senior secondary</p>
            <div className="grid grid-cols-3 gap-2.5">
              {SS_LEVELS.map((level) => (
                <ChoicePill
                  key={level}
                  active={classLevel === level}
                  onClick={() => pickClassLevel(level)}
                >
                  {level}
                </ChoicePill>
              ))}
            </div>
          </div>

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
            <div>
              <p className="field-label">Exams you are sitting (optional)</p>
              <p className="mb-2 text-caption text-muted">
                Pick WAEC, NECO, both, or leave unchecked for class lessons only.
              </p>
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
            </div>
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
                onClick={() => pickDepartment(dept)}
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
          <div className="grid grid-cols-2 gap-2.5">
            {EXAM_TYPES.map((exam) => (
              <ChoicePill
                key={exam}
                active={examType === exam}
                onClick={() => pickPrimaryExam(exam)}
              >
                {exam}
              </ChoicePill>
            ))}
          </div>

          {examType && examType !== "Other" && extraBoardOptions.length > 0 && (
            <div>
              <p className="field-label">Also sitting another exam? (optional)</p>
              <div className="grid grid-cols-2 gap-2.5">
                {extraBoardOptions.map((board) => (
                  <ChoicePill
                    key={board}
                    active={examBoards.includes(board)}
                    onClick={() => toggleExtraBoard(board)}
                  >
                    Also {board}
                  </ChoicePill>
                ))}
              </div>
            </div>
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
              {capped
                ? `${selectedSubjects.length} of ${limit} chosen`
                : `${selectedSubjects.length} chosen`}
            </p>
            {learningMode === "school" && isSS && department && (
              <span className="badge-neutral">{department}</span>
            )}
          </div>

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

          <div className="mt-7 flex gap-3">
            <BackButton onClick={backFromSubjects} />
            <button
              type="button"
              onClick={handleNextFromSubjects}
              className="btn-primary btn-lg min-h-[44px] flex-1"
            >
              Continue
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {step === "review" && (
        <div className="animate-fade-in">
          <dl className="divide-y divide-hairline rounded-lg border border-hairline bg-surface-sunken px-4 py-1">
            <SummaryRow label="Path">
              {GOALS.find((goal) => goal.id === learningMode)?.title ?? "—"}
            </SummaryRow>
            {learningMode === "school" && classLevel && (
              <SummaryRow label="Class">{classLevel}</SummaryRow>
            )}
            {learningMode === "school" && isJSS3 && (
              <SummaryRow label="BECE prep">{juniorExitPrep ? "Yes" : "No"}</SummaryRow>
            )}
            {learningMode === "school" && isSS && department && (
              <SummaryRow label="Department">{department}</SummaryRow>
            )}
            {learningMode === "school" && schoolName.trim() !== "" && (
              <SummaryRow label="School">{schoolName.trim()}</SummaryRow>
            )}
            {(learningMode === "exam" || isSS3) && (
              <SummaryRow label="Exams">
                {examBoards.length > 0 ? examBoards.join(" & ") : examType === "Other" ? "Other" : "Class lessons only"}
              </SummaryRow>
            )}
            <SummaryRow label="Subjects">
              {selectedSubjects.map((subject) => (
                <span key={subject} className="badge-accent">
                  {subject}
                </span>
              ))}
            </SummaryRow>
          </dl>

          {/* The cap bites exactly here: say what Pro changes and where to see it. */}
          {!pro && capped && selectedSubjects.length >= limit && (
            <p className="mt-3 rounded-lg border border-accent/30 bg-accent/[0.06] px-4 py-3 text-body-sm text-muted">
              You picked all {limit} subjects the free plan allows.{" "}
              <Link href="/pricing" className="font-semibold text-accent hover:underline">
                Pro lifts the cap and unlocks unlimited mocks
              </Link>
              .
            </p>
          )}

          <label className="mt-4 flex min-h-[44px] items-start gap-3 rounded-lg border border-hairline p-3 text-body-sm text-muted">
            <input type="checkbox" checked={studyEmailsEnabled} onChange={(event) => setStudyEmailsEnabled(event.target.checked)} className="mt-1" />
            <span>Send me study reminders and learning tips by email. I can turn these off in Settings. Account and plan expiry emails still arrive.</span>
          </label>

          <div className="mt-7 flex gap-3">
            <BackButton onClick={() => setStep("subjects")} />
            <button
              type="button"
              onClick={handleComplete}
              disabled={saving}
              className="btn-primary btn-lg min-h-[44px] flex-1"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {saving ? "Saving your setup…" : "Enter AeroLearn"}
            </button>
          </div>
        </div>
      )}
    </AuthShell>
  )
}
