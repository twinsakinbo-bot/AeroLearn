"use client"

import { useSyncExternalStore } from "react"

import { HOLIDAY_PROMO_END_ISO } from "@/lib/holiday-promo"

/** Whether the holiday snow is in season (and not switched off at build time). */
export function isSnowSeason(): boolean {
  if (process.env.NEXT_PUBLIC_CHRISTMAS_THEME === "0") return false
  return Date.now() <= Date.parse(HOLIDAY_PROMO_END_ISO)
}

/**
 * One preference for the decorative holiday snow, shared by the canvas in the
 * root layout and the on/off switches in the site footer and app settings.
 *
 * Stored as "1" (off) or "0" (on). With nothing stored, snow is on for capable
 * devices and off on low-end phones (<= 4 logical cores) so the decoration
 * never competes with the page.
 */
export const SNOW_PREFERENCE_KEY = "aerolearn-christmas-off-2026"
const CHANGED_EVENT = "aerolearn:snow-preference"

function readStored(): "0" | "1" | null {
  try {
    const value = window.localStorage.getItem(SNOW_PREFERENCE_KEY)
    return value === "0" || value === "1" ? value : null
  } catch {
    return null
  }
}

function defaultEnabled(): boolean {
  const cores = typeof navigator !== "undefined" ? navigator.hardwareConcurrency : undefined
  return !(typeof cores === "number" && cores > 0 && cores <= 4)
}

export function getSnowEnabled(): boolean {
  if (typeof window === "undefined") return false
  const stored = readStored()
  return stored === null ? defaultEnabled() : stored === "0"
}

export function setSnowEnabled(enabled: boolean) {
  try {
    window.localStorage.setItem(SNOW_PREFERENCE_KEY, enabled ? "0" : "1")
  } catch {
    // Private browsing: the change still applies for this page via the event.
  }
  window.dispatchEvent(new Event(CHANGED_EVENT))
}

function subscribe(onChange: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === SNOW_PREFERENCE_KEY) onChange()
  }
  window.addEventListener(CHANGED_EVENT, onChange)
  window.addEventListener("storage", onStorage)
  return () => {
    window.removeEventListener(CHANGED_EVENT, onChange)
    window.removeEventListener("storage", onStorage)
  }
}

const serverSnapshot = () => false

/** Current on/off state. `enabled` is false during server render. */
export function useSnowEnabled(): boolean {
  return useSyncExternalStore(subscribe, getSnowEnabled, serverSnapshot)
}
