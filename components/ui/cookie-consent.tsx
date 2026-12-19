"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useEffect, useId, useState, useSyncExternalStore } from "react"
import { getCookieChoice, saveCookieChoice, subscribeCookieChoice } from "@/lib/cookie-preferences"

const serverChoice = () => null

export function useCookieChoice() {
  return useSyncExternalStore(subscribeCookieChoice, getCookieChoice, serverChoice)
}

const buttonClass = "min-h-11 rounded-xl border-2 border-brand bg-surface px-3 py-2 text-sm font-bold text-foreground hover:bg-surface-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"

function ChoiceButtons() {
  return (
    <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2">
      <button type="button" className={buttonClass} onClick={() => saveCookieChoice("essential")}>
        Essential only
      </button>
      <button type="button" className={buttonClass} onClick={() => saveCookieChoice("optional")}>
        Allow account memory
      </button>
    </div>
  )
}

export function CookieConsentBanner() {
  const choice = useCookieChoice()
  const [mounted, setMounted] = useState(false)
  const pathname = usePathname()
  const titleId = useId()
  useEffect(() => setMounted(true), [])
  if (!mounted || choice || pathname === "/legal/cookies" ||
      /^\/(app|admin|onboarding|maintenance)(\/|$)/.test(pathname ?? "")) return null

  return (
    <section aria-labelledby={titleId} className="fixed inset-x-2 bottom-[max(0.5rem,env(safe-area-inset-bottom))] z-[60] mx-auto max-h-[65vh] max-w-2xl overflow-auto rounded-2xl border-2 border-hairline bg-surface p-4 shadow-xl sm:inset-x-auto sm:right-4 sm:mx-0">
      <h2 id={titleId} className="text-lg font-bold text-foreground">Cookies and browser storage</h2>
      <p className="mb-3 mt-1 max-w-lg text-sm text-muted">
        Essential cookies keep you signed in. If you allow it, this browser can also remember account details for quicker sign-in. Either choice lets you use AeroLearn.
        {" "}<Link href="/legal/cookies#cookie-settings" className="font-semibold underline">Cookie settings</Link>
      </p>
      <ChoiceButtons />
    </section>
  )
}

export function CookiePreferenceSettings() {
  const choice = useCookieChoice()
  return (
    <section id="cookie-settings" className="scroll-mt-24">
      <h2>Cookie settings</h2>
      <p>Change your choice on this browser anytime. Essential only removes remembered account details without signing you out.</p>
      <ChoiceButtons />
      <p role="status" className="text-sm">
        {choice === "optional" ? "Current choice: account memory allowed." :
          choice === "essential" ? "Current choice: essential only." : "Optional account memory is off until you allow it."}
      </p>
    </section>
  )
}
