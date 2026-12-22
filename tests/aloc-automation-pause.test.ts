import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { runInNewContext } from "node:vm"
import ts from "typescript"

const app = new URL("../app/api/", import.meta.url)
const localUrl = "http://127.0.0.1/api/automation/aloc"
const expectedCrons = [
  { path: "/api/email-drip", schedule: "0 9 * * *" },
  { path: "/api/challenges/generate", schedule: "0 0 * * 1" },
  { path: "/api/automation/lessons", schedule: "0 23 * * *" },
  { path: "/api/automation/aloc", schedule: "0 23 * * *" },
  { path: "/api/automation/status-email", schedule: "0 23 * * *" },
]

test("configuration schedules daily ALOC bank sync alongside other crons", () => {
  const config = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"))
  assert.deepEqual(config.crons, expectedCrons)
})

test("ALOC automation GET and POST enforce auth, ALOC token, and AI gateway gate before DB or fetch work", async () => {
  const url = new URL("automation/aloc/route.ts", app)
  const source = readFileSync(url, "utf8")
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText

  let dbCalls = 0
  let fetchCalls = 0
  let aiAutomationEnabled = false
  const env: Record<string, string | undefined> = {}

  const auth = {
    requireSchedulerOrAdmin: async (request: Request) => {
      if (request.headers.get("X-Test-Role") === "accepted") return { ok: true, uid: "admin-1" }
      return { ok: false, response: Response.json({ error: "Synthetic auth denial" }, { status: 401 }) }
    },
  }
  const route = {} as Record<"GET" | "POST", (request: Request) => Promise<Response>>
  runInNewContext(compiled, {
    exports: route,
    Response,
    Headers,
    process: { env },
    require(specifier: string) {
      if (specifier === "next/server") return { NextRequest: Request, NextResponse: Response }
      if (specifier === "@/lib/api-auth") return auth
      if (specifier === "@/lib/ai-provider") return { aiAlocAutomationConfigured: () => aiAutomationEnabled }
      if (specifier === "@/lib/db-admin") return { getAdminDb: () => { dbCalls++; throw new Error("DB must not be called when gated") } }
      if (specifier === "@/app/api/aloc/route") return { POST: async () => { fetchCalls++; throw new Error("ALOC must not be called when gated") } }
      if (specifier === "@/app/api/aloc/review/route") return { POST: async () => { throw new Error("Review must not be called when gated") } }
      if (specifier === "@/app/api/import-questions/route") return { POST: async () => { throw new Error("Import must not be called when gated") } }
      throw new Error(`Unexpected import: ${specifier}`)
    },
  })

  for (const method of ["GET", "POST"] as const) {
    delete env.ALOC_ACCESS_TOKEN
    aiAutomationEnabled = false

    const denied = await route[method](new Request(localUrl, { method }))
    assert.equal(denied.status, 401)
    assert.deepEqual(await denied.json(), { error: "Synthetic auth denial" })

    const missingToken = await route[method](new Request(localUrl, { method, headers: { "X-Test-Role": "accepted" } }))
    assert.equal(missingToken.status, 503)
    assert.match((await missingToken.json()).error, /ALOC_ACCESS_TOKEN/)

    env.ALOC_ACCESS_TOKEN = "synthetic-aloc-token"
    const skipped = await route[method](new Request(localUrl, { method, headers: { "X-Test-Role": "accepted" } }))
    assert.equal(skipped.status, 200)
    const body = await skipped.json()
    assert.equal(body.skipped, true)
    assert.match(body.reason, /AEROLEARN_GATEWAY_ALOC_SYNC_ENABLED/)
  }

  assert.equal(dbCalls, 0)
  assert.equal(fetchCalls, 0)
})
