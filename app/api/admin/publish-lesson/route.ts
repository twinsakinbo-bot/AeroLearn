import { createHash } from "node:crypto"
import { NextRequest, NextResponse } from "next/server"

import { requireAdmin } from "@/lib/api-auth"
import { getAdminDb } from "@/lib/db-admin"
import { importLessonRows } from "@/lib/lesson-import"
import type { Lesson } from "@/lib/types/lesson"

const keyFor = (prefix: string, parts: string[]) =>
  `${prefix}-${createHash("sha256").update(parts.map((part) => part.trim().toLowerCase()).join("|")).digest("hex").slice(0, 32)}`

const validClass = (value: unknown): value is string =>
  typeof value === "string" && (/^(JSS|SS) [123]$/.test(value) || value === "JAMB" || value === "WAEC")

interface StoredDraft {
  title: string
  term?: string
  scope?: string
  classLevel: string
  subject: string
  content: string
  status?: string
  sourceTitle?: string
  sourceUrl?: string
}

/**
 * Human admin-only endpoint to publish AI-reviewed (`staff_review`) lesson drafts
 * into the live `lessons` catalog with one click (single topic or bulk for a subject).
 */
export async function POST(request: NextRequest) {
  const gate = await requireAdmin(request)
  if (!gate.ok) return gate.response

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const classLevel = body?.classLevel
  const subject = typeof body?.subject === "string" ? body.subject.trim() : ""
  const topicTitle = typeof body?.topicTitle === "string" ? body.topicTitle.trim() : ""
  const publishAllApproved = body?.publishAllApproved === true

  if (!validClass(classLevel) || !subject || (!topicTitle && !publishAllApproved)) {
    return NextResponse.json(
      { error: "Provide a valid classLevel, subject, and topicTitle (or publishAllApproved)." },
      { status: 400 },
    )
  }

  try {
    const db = getAdminDb()
    const settings = db.collection("settings")
    const lessonsCol = db.collection("lessons")

    const targetTitles: string[] = []
    if (publishAllApproved) {
      const planSnap = await settings.doc(keyFor("lesson-plan", [classLevel, subject])).get()
      const topics = Array.isArray(planSnap.data()?.topics)
        ? (planSnap.data()!.topics as Array<{ title?: string }>)
        : []
      for (const topic of topics) {
        if (typeof topic?.title === "string" && topic.title.trim()) {
          targetTitles.push(topic.title.trim())
        }
      }
    } else {
      targetTitles.push(topicTitle)
    }

    const readyDrafts: Array<{ docId: string; draft: StoredDraft }> = []
    for (const title of targetTitles) {
      const docId = keyFor("lesson-pipeline", [classLevel, subject, title])
      const snap = await settings.doc(docId).get()
      if (!snap.exists) continue
      const draft = snap.data() as StoredDraft
      if (draft.status === "staff_review" && typeof draft.content === "string" && draft.content.trim()) {
        readyDrafts.push({ docId, draft })
      }
    }

    if (readyDrafts.length === 0) {
      return NextResponse.json(
        { error: "No AI-reviewed drafts are waiting for staff approval." },
        { status: 400 },
      )
    }

    const publishedIds: Record<string, string> = {}
    for (const { docId, draft } of readyDrafts) {
      let writtenId = ""
      const lessonRow: Lesson = {
        subject: draft.subject || subject,
        classLevel: draft.classLevel || classLevel,
        term: (draft.term || "First Term") as Lesson["term"],
        topicTitle: draft.title,
        content: draft.content,
      }

      const result = await importLessonRows([lessonRow], "replace", {
        list: async () =>
          (await lessonsCol.get()).docs.map((row) => ({ id: row.id, data: row.data() as Lesson })),
        newId: () => lessonsCol.doc().id,
        write: async (id, lesson) => {
          writtenId = id
          await lessonsCol.doc(id).set({
            ...(lesson as unknown as Record<string, unknown>),
            publishedBy: gate.uid,
            publishedAt: new Date(),
          })
        },
      })

      if (result.failed > 0 || !writtenId) {
        throw new Error(`Could not publish "${draft.title}".`)
      }

      await settings.doc(docId).set(
        {
          status: "published",
          publishedLessonId: writtenId,
          publishedBy: gate.uid,
          publishedAt: new Date(),
        },
        { merge: true },
      )
      publishedIds[draft.title] = writtenId
    }

    return NextResponse.json({
      ok: true,
      publishedCount: readyDrafts.length,
      publishedIds,
    })
  } catch (error) {
    console.error("Admin lesson publish failed:", error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not publish lesson." },
      { status: 500 },
    )
  }
}
