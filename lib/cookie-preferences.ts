export const COOKIE_CHOICE_KEY = "aerolearn-cookie-choice-v1"
export const SAVED_ACCOUNTS_KEY = "saved-accounts"
const changed = "aerolearn:cookie-choice"
export type CookieChoice = "essential" | "optional"

let sessionChoice: CookieChoice | null = null

export function getCookieChoice(): CookieChoice | null {
  if (typeof window === "undefined") return null
  if (sessionChoice) return sessionChoice
  try {
    const stored = window.localStorage.getItem(COOKIE_CHOICE_KEY)
    return stored === "essential" || stored === "optional" ? stored : null
  } catch {
    return null
  }
}

export function saveCookieChoice(choice: CookieChoice) {
  const before = getCookieChoice()
  sessionChoice = choice
  try {
    const storage = window.localStorage
    // Do not resurrect a pre-consent remembered account on a shared device.
    if (choice === "essential" || before !== "optional") storage.removeItem(SAVED_ACCOUNTS_KEY)
    storage.removeItem("exitIntentDismissed")
    storage.setItem(COOKIE_CHOICE_KEY, choice)
    sessionChoice = null
  } catch {
    // A blocked store should not prevent the choice or sign-in.
  }
  window.dispatchEvent(new Event(changed))
}

export function subscribeCookieChoice(onChange: () => void) {
  function onStorage(event: StorageEvent) {
    if (event.key === null || event.key === COOKIE_CHOICE_KEY) {
      sessionChoice = null
      onChange()
    }
  }
  window.addEventListener(changed, onChange)
  window.addEventListener("storage", onStorage)
  return () => {
    window.removeEventListener(changed, onChange)
    window.removeEventListener("storage", onStorage)
  }
}
