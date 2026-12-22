"use client"

import { useEffect, useRef, useState } from "react"
import { auth, onAuthStateChanged } from "@/lib/auth"

type State = { available: boolean; active: boolean }

export function TimetableCalendarSubscription({ hasTimetable }: { hasTimetable: boolean }) {
  const [state, setState] = useState<State>({ available: false, active: false })
  const [url, setUrl] = useState("")
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const epoch = useRef(0)

  useEffect(() => onAuthStateChanged(auth, async (user) => {
    const requestEpoch = ++epoch.current
    setUrl("")
    setMessage("")
    setBusy(false)
    setState({ available: false, active: false })
    if (!user) return
    try {
      const response = await fetch("/api/timetable-calendar", {
        cache: "no-store", headers: { Authorization: `Bearer ${await user.getIdToken()}` },
      })
      const data = response.ok ? await response.json() : null
      if (data?.available && requestEpoch === epoch.current) setState(data)
    } catch {
      // Timetable generation and saved data remain available.
    }
  }), [])

  async function change(method: "POST" | "DELETE") {
    const user = auth.currentUser
    if (!user || busy) return
    if (method === "POST" && state.active && !window.confirm("Replace the current link? Existing calendar subscriptions will stop updating.")) return
    if (method === "DELETE" && !window.confirm("Stop sharing this timetable? Remove it from your calendar app too.")) return
    const requestEpoch = epoch.current
    setBusy(true)
    setMessage("")
    setUrl("")
    try {
      const response = await fetch("/api/timetable-calendar", {
        method, cache: "no-store", headers: { Authorization: `Bearer ${await user.getIdToken()}` },
      })
      if (!response.ok) throw new Error("Unavailable")
      const data = await response.json()
      if (requestEpoch !== epoch.current) return
      setState((prev) => ({ ...prev, active: Boolean(data.active) }))
      if (typeof data.url === "string") setUrl(data.url)
      if (method === "DELETE") setMessage("Sync stopped. Remove the old subscription from your calendar app.")
    } catch {
      if (requestEpoch === epoch.current) setMessage("Could not update calendar sync. Try again.")
    } finally {
      if (requestEpoch === epoch.current) setBusy(false)
    }
  }

  if (!state.available) return null

  return (
    <section className="card mb-6 space-y-3 p-4 sm:p-5" aria-labelledby="calendar-sync-heading">
      <h2 id="calendar-sync-heading" className="text-body-sm font-semibold text-foreground">Calendar sync</h2>
      <p className="text-caption text-muted">
        Create a read-only subscription for your saved timetable. Changes appear when your calendar refreshes.
        AeroLearn does not read or edit your other calendar events.
      </p>
      <p className="text-caption text-muted">
        Anyone who has the link can see this timetable. Share it only with the calendar you choose.
        Apple Calendar: add a subscription URL. Google Calendar on a computer: use Other calendars → From URL if available; refresh can be delayed.
      </p>
      <div className="flex flex-wrap gap-2.5">
        <button type="button" className="btn-secondary min-h-[44px]" disabled={busy || (!hasTimetable && !state.active)} onClick={() => change("POST")}>
          {state.active ? "Replace subscription link" : "Create subscription link"}
        </button>
        {state.active && (
          <button type="button" className="btn-secondary min-h-[44px]" disabled={busy} onClick={() => change("DELETE")}>Stop calendar sync</button>
        )}
      </div>
      {url && (
        <div className="space-y-2">
          <label htmlFor="calendar-subscription-url" className="field-label">Subscription link (shown once)</label>
          <input id="calendar-subscription-url" readOnly value={url} onFocus={(event) => event.currentTarget.select()} className="field-input w-full" autoComplete="off" spellCheck={false} />
          <button type="button" className="btn-secondary min-h-[44px]" onClick={async () => {
            try {
              await navigator.clipboard.writeText(url)
              setMessage("Link copied.")
            } catch {
              setMessage("Select the link and copy it manually.")
            }
          }}>Copy subscription link</button>
        </div>
      )}
      {message && <p role="status" className="text-caption text-muted">{message}</p>}
    </section>
  )
}
