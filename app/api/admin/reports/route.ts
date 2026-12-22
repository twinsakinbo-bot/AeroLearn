import { NextRequest, NextResponse } from "next/server"

import { requireAdmin } from "@/lib/api-auth"
import { getAdminDb } from "@/lib/db-admin"

const VALID_STATUSES = new Set(["open", "resolved", "dismissed"])

function toIso(value: unknown): string | null {
  if (!value) return null
  if (typeof value === "string") return value
  if (value instanceof Date) return value.toISOString()
  if (typeof value === "object" && "toDate" in (value as Record<string, unknown>)) {
    const fn = (value as { toDate?: () => Date }).toDate
    if (typeof fn === "function") return fn().toISOString()
  }
  return null
}

export async function GET(request: NextRequest) {
  const gate = await requireAdmin(request)
  if (!gate.ok) return gate.response

  try {
    const db = getAdminDb()
    const snap = await db.collection("reports").get()
    const reports = snap.docs
      .map((doc) => {
        const data = (doc.data() || {}) as Record<string, unknown>
        const status =
          typeof data.status === "string" && VALID_STATUSES.has(data.status)
            ? data.status
            : "open"
        return {
          id: doc.id,
          reportedBy: typeof data.reportedBy === "string" ? data.reportedBy : null,
          contentType: typeof data.contentType === "string" ? data.contentType : "unknown",
          contentId: typeof data.contentId === "string" ? data.contentId : "",
          subject: typeof data.subject === "string" ? data.subject : null,
          classLevel: typeof data.classLevel === "string" ? data.classLevel : null,
          contextLabel: typeof data.contextLabel === "string" ? data.contextLabel : null,
          reason: typeof data.reason === "string" ? data.reason : "Reported issue",
          detail: typeof data.detail === "string" ? data.detail : "",
          status,
          resolutionNote: typeof data.resolutionNote === "string" ? data.resolutionNote : "",
          resolvedBy: typeof data.resolvedBy === "string" ? data.resolvedBy : null,
          createdAt: toIso(data.createdAt),
          resolvedAt: toIso(data.resolvedAt),
        }
      })
      .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""))

    const counts = {
      open: reports.filter((r) => r.status === "open").length,
      resolved: reports.filter((r) => r.status === "resolved").length,
      dismissed: reports.filter((r) => r.status === "dismissed").length,
      total: reports.length,
    }

    return NextResponse.json(
      { reports: reports.slice(0, 200), counts },
      { headers: { "Cache-Control": "no-store" } },
    )
  } catch (error) {
    console.error("Failed to load student reports:", error)
    return NextResponse.json({ error: "Could not load student reports." }, { status: 500 })
  }
}

export async function PATCH(request: NextRequest) {
  const gate = await requireAdmin(request)
  if (!gate.ok) return gate.response

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const id = typeof body?.id === "string" ? body.id.trim() : ""
  const status = typeof body?.status === "string" ? body.status.trim() : ""
  const resolutionNote =
    typeof body?.resolutionNote === "string" ? body.resolutionNote.trim().slice(0, 500) : ""

  if (!id || !VALID_STATUSES.has(status)) {
    return NextResponse.json(
      { error: "Provide a valid report id and status (open, resolved, or dismissed)." },
      { status: 400 },
    )
  }

  try {
    const db = getAdminDb()
    const ref = db.collection("reports").doc(id)
    const snap = await ref.get()
    if (!snap.exists) {
      return NextResponse.json({ error: "Report not found." }, { status: 404 })
    }

    const now = new Date()
    await ref.set(
      {
        status,
        resolutionNote,
        resolvedBy: status === "open" ? null : gate.uid,
        resolvedAt: status === "open" ? null : now,
        updatedAt: now,
      },
      { merge: true },
    )

    return NextResponse.json({ ok: true, id, status })
  } catch (error) {
    console.error("Failed to update student report:", error)
    return NextResponse.json({ error: "Could not update report status." }, { status: 500 })
  }
}
