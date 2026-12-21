import { requireSchedulerOrAdmin } from "@/lib/api-auth"

async function execute(request: Request) {
  const gate = await requireSchedulerOrAdmin(request)
  if (!gate.ok) return gate.response

  // The former job copied provider content into permanent storage. Keep it
  // stopped until a separately approved workflow permits retention.
  return Response.json({
    paused: true,
    error: "The legacy ALOC bank refresh is paused. Existing practice is unchanged.",
  }, { status: 503, headers: { "Cache-Control": "no-store" } })
}

export const GET = execute
export const POST = execute
