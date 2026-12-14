import { NextResponse } from "next/server"

import { requireUser } from "@/lib/api-auth"
import { getAdminDb } from "@/lib/db-admin"
import { getSupabaseAdmin } from "@/lib/supabase/admin"

/** Legacy receipt-backed passes remain unavailable to preview-enrolled users. */
export async function POST(request: Request) {
  const gate = await requireUser(request)
  if (!gate.ok) return gate.response
  const body = await request.json().catch(() => null)
  try {
    const db = getAdminDb()
    let requestId = typeof body?.requestId === "string" ? body.requestId.trim() : ""
    if (!requestId) {
      const pending = await db.collection("verificationRequests")
        .where("userId", "==", gate.uid)
        .where("status", "==", "pending")
        .orderBy("createdAt", "desc")
        .limit(1)
        .get()
      requestId = pending.docs[0]?.id ?? ""
    }
    if (!/^[a-zA-Z0-9_-]{10,100}$/.test(requestId)) {
      return NextResponse.json({ error: "A valid pending receipt is required." }, { status: 400 })
    }
    const { data, error } = await getSupabaseAdmin().rpc("request_trust_pass", {
      p_uid: gate.uid,
      p_request_id: requestId,
    })
    if (error || !data) throw new Error("Trust Pass decision unavailable")
    if (data.reason === "invalid-receipt") {
      return NextResponse.json({ error: "The pending receipt could not be verified." }, { status: 404 })
    }
    if (data.reason === "missing-profile") {
      return NextResponse.json({ error: "Your account was not found." }, { status: 404 })
    }
    return NextResponse.json(data, { headers: { "Cache-Control": "private, no-store" } })
  } catch (error) {
    console.error("Could not grant Trust Pass:", error)
    return NextResponse.json({ error: "The receipt was saved, but the Trust Pass could not start. Contact support." }, { status: 503 })
  }
}
