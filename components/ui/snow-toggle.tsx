"use client"

import { useEffect, useState } from "react"
import { Snowflake } from "lucide-react"

import { isSnowSeason, setSnowEnabled, useSnowEnabled } from "@/lib/snow-preference"

/**
 * On/off switch for the decorative holiday snow. Shown only while the snow is
 * in season. Lives in the site footer and in app settings so it never floats
 * over page content or collides with the practice action bar or tab bar.
 */
export function SnowToggle({ className }: { className?: string }) {
  const enabled = useSnowEnabled()
  const [inSeason, setInSeason] = useState(false)

  useEffect(() => {
    setInSeason(isSnowSeason())
  }, [])

  if (!inSeason) return null

  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      onClick={() => setSnowEnabled(!enabled)}
      className={
        className ??
        "inline-flex min-h-11 items-center gap-2 rounded-full border border-hairline bg-surface px-3 py-2 text-caption font-semibold text-foreground transition-colors hover:border-accent/40"
      }
    >
      <Snowflake size={15} className={enabled ? "text-accent" : "text-muted"} aria-hidden="true" />
      <span>Falling snow</span>
      <span
        aria-hidden="true"
        className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
          enabled ? "bg-accent" : "bg-surface-sunken"
        }`}
      >
        <span
          className={`inline-block h-4 w-4 rounded-full bg-surface shadow-sm transition-transform ${
            enabled ? "translate-x-[1.125rem]" : "translate-x-0.5"
          }`}
        />
      </span>
    </button>
  )
}
