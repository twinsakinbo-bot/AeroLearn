import { randomUUID } from "node:crypto"
import { requireUser } from "@/lib/api-auth"
import { getSupabaseAdmin } from "@/lib/supabase/admin"
import { calendarEnabled, calendarHeaders, hashCalendarKey, mintCalendarKey } from "@/lib/timetable-calendar-link"

export const dynamic = "force-dynamic"
const table = "timetable_calendar_links"
const json = (body: object, status = 200) => Response.json(body, { status, headers: calendarHeaders })
const sameOrigin = (req: Request) => req.headers.get("origin") === new URL(req.url).origin

export async function GET(req: Request) {
  const gate = await requireUser(req)
  if (!gate.ok) return gate.response
  if (!calendarEnabled()) return json({ available: false, active: false })
  try {
    const { data, error } = await getSupabaseAdmin().from(table).select("created_at")
      .eq("user_id", gate.uid).maybeSingle()
    return error ? json({ available: false, active: false }, 503) : json({ available: true, active: !!data })
  } catch {
    return json({ available: false, active: false }, 503)
  }
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ error: "Open AeroLearn to change calendar sync." }, 403)
  const gate = await requireUser(req)
  if (!gate.ok) return gate.response
  if (!calendarEnabled()) return json({ error: "Calendar sync is unavailable." }, 503)
  try {
    const key = mintCalendarKey()
    const { error } = await getSupabaseAdmin().from(table).upsert({
      user_id: gate.uid,
      calendar_id: randomUUID(),
      token_hash: hashCalendarKey(key),
      created_at: new Date().toISOString(),
    }, { onConflict: "user_id" })
    if (error) return json({ error: "Calendar sync is unavailable." }, 503)
    const url = new URL("/api/timetable-calendar/feed", req.url)
    url.searchParams.set("key", key)
    return json({ available: true, active: true, url: url.toString() })
  } catch {
    return json({ error: "Calendar sync is unavailable." }, 503)
  }
}

export async function DELETE(req: Request) {
  if (!sameOrigin(req)) return json({ error: "Open AeroLearn to change calendar sync." }, 403)
  const gate = await requireUser(req)
  if (!gate.ok) return gate.response
  try {
    const { error } = await getSupabaseAdmin().from(table).delete().eq("user_id", gate.uid)
    return error ? json({ error: "Calendar sync is unavailable." }, 503) : json({ active: false })
  } catch {
    return json({ error: "Calendar sync is unavailable." }, 503)
  }
}
