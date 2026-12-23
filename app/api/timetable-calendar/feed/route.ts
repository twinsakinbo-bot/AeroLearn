import { SUBJECTS } from "@/lib/constants"
import { getSupabaseAdmin } from "@/lib/supabase/admin"
import { calendarEnabled, calendarHeaders, calendarProfileIcs, hashCalendarKey } from "@/lib/timetable-calendar-link"

export const dynamic = "force-dynamic"
const unavailable = (status: number) => new Response(null, { status, headers: calendarHeaders })

export async function GET(req: Request) {
  if (!calendarEnabled()) return unavailable(404)
  const key = new URL(req.url).searchParams.get("key")
  const hash = key && hashCalendarKey(key)
  if (!hash) return unavailable(404)
  try {
    const { data, error } = await getSupabaseAdmin().rpc("read_timetable_calendar", { p_hash: hash }).maybeSingle()
    if (error) return unavailable(503)
    if (!data) return unavailable(404)
    const calendar = calendarProfileIcs(data as Parameters<typeof calendarProfileIcs>[0], SUBJECTS)
    if (calendar === null) return unavailable(503)
    return new Response(calendar, { headers: { ...calendarHeaders, "Content-Type": "text/calendar; charset=utf-8" } })
  } catch {
    return unavailable(503)
  }
}
