import type { AlocExamType } from "./mock-subject-catalog"

/**
 * Server-only simulated ALOC metadata adapter for preview and local testing.
 *
 * Completely isolated from legacy `ALOC_ACCESS_TOKEN` and `/api/aloc`:
 * - Zero outbound HTTP calls
 * - Zero API keys or provider credentials
 * - Zero question text, options, passages, or answer keys
 * - Zero provider credits spent (`providerCreditsUsed: 0`)
 */

export const ALOC_CATALOG_CACHE_TTL_SECONDS = 300

export type AlocCatalogScenario =
  | "default"
  | "all_verified"
  | "lookup_timeout"
  | "lookup_server_error"
  | "lookup_rate_limited"

export const ALOC_CATALOG_SCENARIOS: readonly AlocCatalogScenario[] = [
  "default",
  "all_verified",
  "lookup_timeout",
  "lookup_server_error",
  "lookup_rate_limited",
] as const

export interface AlocCatalogEntry {
  readonly subjectSlug: string
  readonly examType: AlocExamType
  readonly questionCount: number
  readonly yearsAvailable: readonly number[]
  readonly updatedAt: string
}

export type AlocCatalogFetchResult =
  | {
      ok: true
      source: "simulated"
      scenario: AlocCatalogScenario
      fetchedAt: string
      cacheTtlSeconds: number
      entries: readonly AlocCatalogEntry[]
      providerCreditsUsed: 0
      fromCache: boolean
    }
  | {
      ok: false
      source: "simulated"
      scenario: AlocCatalogScenario
      errorCode: "timeout" | "upstream_5xx" | "rate_limited"
      message: string
      retryable: true
      providerCreditsUsed: 0
    }

const FIXTURE_UPDATED_AT = "2026-12-21T09:00:00Z"
const RECENT_YEARS = Object.freeze([2019, 2020, 2021, 2022, 2023, 2024])
const SHORT_YEARS = Object.freeze([2022, 2023])

function entry(
  examType: AlocExamType,
  subjectSlug: string,
  questionCount: number,
  yearsAvailable: readonly number[] = RECENT_YEARS,
): AlocCatalogEntry {
  return Object.freeze({
    subjectSlug,
    examType,
    questionCount,
    yearsAvailable: Object.freeze([...yearsAvailable]),
    updatedAt: FIXTURE_UPDATED_AT,
  })
}

const DEFAULT_ENTRIES: readonly AlocCatalogEntry[] = Object.freeze([
  // JAMB (jamb_utme_180 requires 60 English + 40 per elective)
  entry("jamb", "english", 240),
  entry("jamb", "mathematics", 180),
  entry("jamb", "physics", 160),
  entry("jamb", "chemistry", 155),
  entry("jamb", "biology", 170),
  entry("jamb", "economics", 130),
  entry("jamb", "government", 115),
  entry("jamb", "literature", 95),
  entry("jamb", "commerce", 85),
  entry("jamb", "accounting", 32, SHORT_YEARS), // insufficient (< 40)
  entry("jamb", "geography", 28, SHORT_YEARS), // insufficient (< 40)
  entry("jamb", "history", 0, []), // insufficient (< 40)

  // WAEC (waec_standard_50 requires 50 objective questions per subject)
  entry("waec", "english", 185),
  entry("waec", "physics", 140),
  entry("waec", "chemistry", 120),
  entry("waec", "biology", 160),
  entry("waec", "economics", 110),
  entry("waec", "government", 90),
  entry("waec", "civiceducation", 64),
  entry("waec", "mathematics", 41, SHORT_YEARS), // insufficient (< 50), grounded in handoff §4

  // NECO metadata exists in bank, but no full timed NECO preset is verified yet.
  entry("neco", "civiceducation", 72),
  entry("neco", "commerce", 58),
  entry("neco", "government", 65),
  entry("neco", "english", 22, SHORT_YEARS),
  entry("neco", "mathematics", 18, SHORT_YEARS),
])

const ALL_VERIFIED_ENTRIES: readonly AlocCatalogEntry[] = Object.freeze([
  entry("jamb", "english", 240),
  entry("jamb", "mathematics", 180),
  entry("jamb", "physics", 160),
  entry("jamb", "chemistry", 155),
  entry("jamb", "biology", 170),
  entry("jamb", "economics", 130),
  entry("jamb", "government", 115),
  entry("jamb", "literature", 95),
  entry("jamb", "commerce", 85),
  entry("jamb", "accounting", 90),
  entry("jamb", "geography", 85),
  entry("jamb", "history", 60),

  entry("waec", "english", 185),
  entry("waec", "physics", 140),
  entry("waec", "chemistry", 120),
  entry("waec", "biology", 160),
  entry("waec", "economics", 110),
  entry("waec", "government", 90),
  entry("waec", "civiceducation", 64),
  entry("waec", "mathematics", 110),

  // NECO still has no verified full preset, so metadata alone never enables a NECO mock.
  entry("neco", "civiceducation", 72),
  entry("neco", "commerce", 58),
  entry("neco", "government", 65),
  entry("neco", "english", 22, SHORT_YEARS),
  entry("neco", "mathematics", 18, SHORT_YEARS),
])

function sanitizeMetadataEntry(raw: AlocCatalogEntry): AlocCatalogEntry {
  const validExamType: AlocExamType =
    raw.examType === "jamb" || raw.examType === "waec" || raw.examType === "neco"
      ? raw.examType
      : (() => {
          throw new Error("Invalid ALOC metadata examType")
        })()

  if (typeof raw.subjectSlug !== "string" || !/^[a-z][a-z0-9_-]{0,49}$/.test(raw.subjectSlug)) {
    throw new Error("Invalid ALOC metadata subjectSlug")
  }
  if (!Number.isInteger(raw.questionCount) || raw.questionCount < 0) {
    throw new Error("Invalid ALOC metadata questionCount")
  }
  const years = Array.isArray(raw.yearsAvailable)
    ? raw.yearsAvailable.filter((y) => Number.isInteger(y) && y >= 1900 && y <= 2100)
    : []

  return Object.freeze({
    subjectSlug: raw.subjectSlug,
    examType: validExamType,
    questionCount: raw.questionCount,
    yearsAvailable: Object.freeze([...years]),
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : FIXTURE_UPDATED_AT,
  })
}

interface CacheBucket {
  readonly scenario: AlocCatalogScenario
  readonly fetchedAt: string
  readonly expiresAtMs: number
  readonly entries: readonly AlocCatalogEntry[]
}

/**
 * In-memory metadata-only cache.
 * Strips any unexpected fields on write so question content, answers, or user IDs
 * can never be retained in cache storage.
 */
export class AlocMetadataCache {
  private readonly ttlMs: number
  private readonly buckets = new Map<AlocCatalogScenario, CacheBucket>()

  constructor(ttlSeconds: number = ALOC_CATALOG_CACHE_TTL_SECONDS) {
    this.ttlMs = Math.max(0, ttlSeconds) * 1000
  }

  get(scenario: AlocCatalogScenario, nowMs: number): { fetchedAt: string; entries: readonly AlocCatalogEntry[] } | null {
    const bucket = this.buckets.get(scenario)
    if (!bucket) return null
    if (nowMs >= bucket.expiresAtMs) {
      this.buckets.delete(scenario)
      return null
    }
    return {
      fetchedAt: bucket.fetchedAt,
      entries: bucket.entries,
    }
  }

  set(scenario: AlocCatalogScenario, entries: readonly AlocCatalogEntry[], nowMs: number): { fetchedAt: string; entries: readonly AlocCatalogEntry[] } {
    const sanitized = Object.freeze(entries.map((item) => sanitizeMetadataEntry(item)))
    const fetchedAt = new Date(nowMs).toISOString()
    this.buckets.set(scenario, {
      scenario,
      fetchedAt,
      expiresAtMs: nowMs + this.ttlMs,
      entries: sanitized,
    })
    return { fetchedAt, entries: sanitized }
  }

  clear(): void {
    this.buckets.clear()
  }
}

export function isAlocCatalogScenario(value: unknown): value is AlocCatalogScenario {
  return typeof value === "string" && (ALOC_CATALOG_SCENARIOS as readonly string[]).includes(value)
}

export function fetchSimulatedAlocCatalog(options: {
  scenario?: AlocCatalogScenario
  cache?: AlocMetadataCache
  nowMs?: number
  bypassCache?: boolean
} = {}): AlocCatalogFetchResult {
  const scenario: AlocCatalogScenario = options.scenario ?? "default"
  const nowMs = options.nowMs ?? Date.now()
  const cache = options.cache

  if (scenario === "lookup_timeout") {
    return {
      ok: false,
      source: "simulated",
      scenario,
      errorCode: "timeout",
      message: "The simulated ALOC availability check timed out before responding.",
      retryable: true,
      providerCreditsUsed: 0,
    }
  }

  if (scenario === "lookup_server_error") {
    return {
      ok: false,
      source: "simulated",
      scenario,
      errorCode: "upstream_5xx",
      message: "ALOC catalog metadata is temporarily unavailable (simulated 503).",
      retryable: true,
      providerCreditsUsed: 0,
    }
  }

  if (scenario === "lookup_rate_limited") {
    return {
      ok: false,
      source: "simulated",
      scenario,
      errorCode: "rate_limited",
      message: "Availability checks are temporarily rate-limited (simulated 429). Wait a moment and retry.",
      retryable: true,
      providerCreditsUsed: 0,
    }
  }

  if (cache && !options.bypassCache) {
    const cached = cache.get(scenario, nowMs)
    if (cached) {
      return {
        ok: true,
        source: "simulated",
        scenario,
        fetchedAt: cached.fetchedAt,
        cacheTtlSeconds: ALOC_CATALOG_CACHE_TTL_SECONDS,
        entries: cached.entries,
        providerCreditsUsed: 0,
        fromCache: true,
      }
    }
  }

  const rawEntries = scenario === "all_verified" ? ALL_VERIFIED_ENTRIES : DEFAULT_ENTRIES
  if (cache) {
    const stored = cache.set(scenario, rawEntries, nowMs)
    return {
      ok: true,
      source: "simulated",
      scenario,
      fetchedAt: stored.fetchedAt,
      cacheTtlSeconds: ALOC_CATALOG_CACHE_TTL_SECONDS,
      entries: stored.entries,
      providerCreditsUsed: 0,
      fromCache: false,
    }
  }

  return {
    ok: true,
    source: "simulated",
    scenario,
    fetchedAt: new Date(nowMs).toISOString(),
    cacheTtlSeconds: ALOC_CATALOG_CACHE_TTL_SECONDS,
    entries: Object.freeze(rawEntries.map((item) => sanitizeMetadataEntry(item))),
    providerCreditsUsed: 0,
    fromCache: false,
  }
}
