/**
 * Canonical email normalization and disposable-domain filtering.
 *
 * Prevents one student from registering multiple accounts or claiming multiple
 * free trials using Gmail dot/plus aliases (`a.b+2@gmail.com` -> `ab@gmail.com`),
 * `googlemail.com` swaps, or throwaway temporary email services.
 */

const GMAIL_DOMAINS = new Set(["gmail.com", "googlemail.com"])
const PLUS_ALIAS_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "msn.com",
  "icloud.com",
  "me.com",
  "mac.com",
  "proton.me",
  "protonmail.com",
  "fastmail.com",
  "zoho.com",
])
const YAHOO_DOMAINS = new Set(["yahoo.com", "yahoo.co.uk", "ymail.com", "rocketmail.com"])

const DISPOSABLE_DOMAINS = new Set([
  "10minutemail.com",
  "10minutemail.net",
  "20minutemail.com",
  "burnermail.io",
  "crazymailing.com",
  "dispostable.com",
  "dropmail.me",
  "emailondeck.com",
  "fakeinbox.com",
  "fakemail.net",
  "getairmail.com",
  "getnada.com",
  "grr.la",
  "guerrillamail.biz",
  "guerrillamail.com",
  "guerrillamail.de",
  "guerrillamail.info",
  "guerrillamail.net",
  "guerrillamail.org",
  "guerrillamailblock.com",
  "harakirimail.com",
  "inboxkitten.com",
  "jetable.org",
  "mailcatch.com",
  "maildrop.cc",
  "mailinator.com",
  "mailinator.net",
  "mailinator.org",
  "mailnesia.com",
  "mintemail.com",
  "moakt.com",
  "mohmal.com",
  "mytemp.email",
  "nada.email",
  "pokemail.net",
  "sharklasers.com",
  "spam4.me",
  "spamgourmet.com",
  "temp-mail.io",
  "temp-mail.org",
  "tempail.com",
  "tempmail.com",
  "tempmail.net",
  "tempmailo.com",
  "tempr.email",
  "throwawaymail.com",
  "tmailor.com",
  "trashmail.com",
  "trashmail.me",
  "trashmail.net",
  "yopmail.com",
  "yopmail.fr",
  "yopmail.net",
])

export function canonicalizeEmail(raw: string): string {
  const cleaned = raw.trim().toLowerCase()
  const at = cleaned.lastIndexOf("@")
  if (at <= 0 || at === cleaned.length - 1) return cleaned

  let local = cleaned.slice(0, at)
  let domain = cleaned.slice(at + 1)

  if (GMAIL_DOMAINS.has(domain)) {
    domain = "gmail.com"
    const plus = local.indexOf("+")
    if (plus >= 0) local = local.slice(0, plus)
    local = local.replace(/\./g, "")
  } else if (PLUS_ALIAS_DOMAINS.has(domain)) {
    const plus = local.indexOf("+")
    if (plus >= 0) local = local.slice(0, plus)
  } else if (YAHOO_DOMAINS.has(domain)) {
    const dash = local.indexOf("-")
    if (dash >= 0) local = local.slice(0, dash)
  }

  return `${local}@${domain}`
}

export function emailDomainOf(raw: string): string {
  const cleaned = raw.trim().toLowerCase()
  const at = cleaned.lastIndexOf("@")
  if (at <= 0 || at === cleaned.length - 1) return ""
  return cleaned.slice(at + 1)
}

export function isDisposableEmailDomain(raw: string): boolean {
  const domain = emailDomainOf(raw)
  if (!domain) return false
  if (DISPOSABLE_DOMAINS.has(domain)) return true
  for (const blocked of DISPOSABLE_DOMAINS) {
    if (domain.endsWith(`.${blocked}`)) return true
  }
  return false
}
