"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { auth, onAuthStateChanged } from "@/lib/auth"
import { db, doc, getDoc, updateDoc } from "@/lib/db"
import { Loader2, LogOut, Save, User } from "lucide-react"
import Link from "next/link"

import { LearningPathFields } from "@/components/onboarding/LearningPathFields"
import { LoadingState } from "@/components/ui/loading-state"
import { PageHeader } from "@/components/ui/page-header"
import { SnowToggle } from "@/components/ui/snow-toggle"
import {
  buildLearnerProfilePatch,
  normalizeLearnerProfile,
  validateLearnerSetup,
  type LearnerSetupDraft,
} from "@/lib/learner-profile"
import { isProUser } from "@/lib/subscription"
import { cn } from "@/lib/utils"

type Banner = { tone: "success" | "error"; text: string }

const EMPTY_DRAFT: LearnerSetupDraft = {
  learningMode: null,
  classLevel: null,
  department: null,
  schoolName: "",
  examType: null,
  examBoards: [],
  juniorExitPrep: false,
  subjects: [],
  studyEmailsEnabled: true,
}

export default function SettingsPage() {
  const router = useRouter()
  const [uid, setUid] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [isPro, setIsPro] = useState(false)
  const [draft, setDraft] = useState<LearnerSetupDraft>(EMPTY_DRAFT)
  const [saving, setSaving] = useState(false)
  const [banner, setBanner] = useState<Banner | null>(null)

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        router.replace("/auth/login")
        return
      }
      setUid(user.uid)
      try {
        const snap = await getDoc(doc(db, "users", user.uid))
        const data = snap.data()
        if (data) {
          const normalized = normalizeLearnerProfile(data)
          setIsPro(isProUser(data))
          setDraft({
            learningMode: normalized.learningMode,
            classLevel: normalized.classLevel,
            department: normalized.department,
            schoolName: normalized.schoolName,
            examType: normalized.examType,
            examBoards: [...normalized.examBoards],
            juniorExitPrep: normalized.juniorExitPrep,
            subjects: [...normalized.subjects],
            studyEmailsEnabled: data.studyEmailsEnabled !== false,
          })
        }
      } catch (error) {
        console.error("Failed to load your settings:", error)
        setBanner({ tone: "error", text: "We could not load your settings. Reload the page." })
      } finally {
        setLoading(false)
      }
    })
    return () => unsubscribe()
  }, [router])

  const save = async () => {
    if (!uid || saving) return
    const check = validateLearnerSetup(draft, { isPro })
    if (!check.ok) {
      setBanner({ tone: "error", text: check.message })
      return
    }
    setSaving(true)
    setBanner(null)
    try {
      // Only updates learning-setup fields; XP, streak, completed lessons, and mock history stay intact.
      await updateDoc(doc(db, "users", uid), {
        ...buildLearnerProfilePatch(draft),
        updatedAt: new Date(),
      })
      setBanner({ tone: "success", text: "Settings saved. Your study history is unchanged." })
    } catch (error) {
      console.error("Failed to save your settings:", error)
      setBanner({ tone: "error", text: "That did not save. Try again." })
    } finally {
      setSaving(false)
    }
  }

  const signOut = async () => {
    try {
      await auth.signOut()
      router.replace("/auth/login")
    } catch (error) {
      console.error("Sign out failed:", error)
      setBanner({ tone: "error", text: "That did not work. Try again." })
    }
  }

  if (loading) return <LoadingState full text="Loading your settings…" />

  return (
    <div className="animate-fade-in">
      <PageHeader
        eyebrow="Settings"
        title="Your learning path"
        subtitle="Update your class, exams, or saved subjects anytime. Your study history stays safe."
      />

      {banner && (
        <p
          role={banner.tone === "error" ? "alert" : "status"}
          className={cn(
            "mb-6 flex items-start gap-2.5 rounded-lg border px-4 py-3 text-body-sm",
            banner.tone === "error"
              ? "border-danger/30 bg-danger/[0.06] text-danger"
              : "border-success/30 bg-success/[0.06] text-success",
          )}
        >
          {banner.text}
        </p>
      )}

      <div className="space-y-6">
        <section className="card p-5 sm:p-6">
          <LearningPathFields
            draft={draft}
            onChange={(next) => {
              setDraft(next)
              if (banner?.tone === "success") setBanner(null)
            }}
            isPro={isPro}
            showSchoolName
            onValidationNotice={(message) => {
              if (message) setBanner({ tone: "error", text: message })
              else if (banner?.tone === "error") setBanner(null)
            }}
          />
        </section>

        <section className="card p-5 sm:p-6">
          <h2 className="text-body font-semibold text-foreground">Appearance</h2>
          <p className="mt-1 text-body-sm text-muted">
            A little seasonal decoration, off by default on low-end phones.
          </p>
          <div className="mt-3">
            <SnowToggle />
          </div>
        </section>

        <section className="card p-5 sm:p-6">
          <h2 className="text-body font-semibold text-foreground">Email reminders</h2>
          <label className="mt-3 flex min-h-[44px] cursor-pointer items-start gap-3 text-body-sm text-muted">
            <input
              type="checkbox"
              checked={draft.studyEmailsEnabled}
              onChange={(event) =>
                setDraft((prev) => ({ ...prev, studyEmailsEnabled: event.target.checked }))
              }
              className="mt-1 h-4 w-4 shrink-0 accent-brand-600"
            />
            <span>
              Send me study reminders and learning tips. Turn this off and save to opt out. Account and plan expiry emails still arrive.
            </span>
          </label>
        </section>

        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="btn-primary min-h-[44px] w-full sm:w-auto"
        >
          {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          <Save size={16} aria-hidden="true" />
          {saving ? "Saving…" : "Save preferences"}
        </button>

        <section className="card mt-8 p-5 sm:p-6">
          <h2 className="field-label">Account</h2>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <li>
              <Link
                href="/app/profile"
                className="flex min-h-[44px] items-center justify-between rounded-lg border border-hairline bg-surface-sunken p-4 text-body-sm font-semibold text-foreground transition-colors hover:bg-surface-hover"
              >
                <span className="flex items-center gap-2">
                  <User size={16} className="text-muted" aria-hidden="true" />
                  View profile
                </span>
                <span className="text-muted">→</span>
              </Link>
            </li>
            <li>
              <button
                type="button"
                onClick={signOut}
                className="flex min-h-[44px] w-full items-center justify-between rounded-lg border border-danger/30 bg-danger/[0.06] p-4 text-body-sm font-semibold text-danger transition-colors hover:bg-danger/[0.08]"
              >
                <span className="flex items-center gap-2">
                  <LogOut size={16} aria-hidden="true" />
                  Sign out
                </span>
              </button>
            </li>
          </ul>
        </section>
      </div>
    </div>
  )
}
