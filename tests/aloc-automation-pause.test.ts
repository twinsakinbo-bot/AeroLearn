import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { runInNewContext } from "node:vm"
import ts from "typescript"

const app = new URL("../app/api/", import.meta.url)
const localUrl = "http://127.0.0.1/api/automation/aloc"
const otherCrons = [
  { path: "/api/email-drip", schedule: "0 9 * * *" },
  { path: "/api/challenges/generate", schedule: "0 0 * * 1" },
  { path: "/api/automation/lessons", schedule: "0 23 * * *" },
  { path: "/api/automation/status-email", schedule: "0 23 * * *" },
]

test("configuration removes only the legacy ALOC cron", () => {
  const config = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"))
  assert.deepEqual(config.crons, otherCrons)
})

test("legacy GET and POST retain auth and stop before DB or provider work", async () => {
  const url = new URL("automation/aloc/route.ts", app)
  const source = readFileSync(url, "utf8")
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const auth = {
    requireSchedulerOrAdmin: async (request: Request) => {
      if (request.headers.get("X-Test-Role") === "accepted") return { ok: true }
      return { ok: false, response: Response.json({ error: "Synthetic auth denial" }, { status: 401 }) }
    },
  }
  const route = {} as Record<"GET" | "POST", (request: Request) => Promise<Response>>
  runInNewContext(compiled, {
    exports: route,
    Response,
    require(specifier: string) {
      assert.equal(specifier, "@/lib/api-auth", "paused route must not load DB or provider code")
      return auth
    },
  })
  for (const method of ["GET", "POST"] as const) {
    const denied = await route[method](new Request(localUrl, { method }))
    assert.equal(denied.status, 401)
    assert.deepEqual(await denied.json(), { error: "Synthetic auth denial" })

    const paused = await route[method](new Request(localUrl, { method, headers: { "X-Test-Role": "accepted" } }))
    assert.equal(paused.status, 503)
    assert.equal(paused.headers.get("cache-control"), "no-store")
    assert.deepEqual(await paused.json(), {
      paused: true,
      error: "The legacy ALOC bank refresh is paused. Existing practice is unchanged.",
    })
  }
})
