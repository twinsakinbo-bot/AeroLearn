import { requireUser } from "@/lib/api-auth";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { retailPreviewEnabled } from "@/lib/retail/contracts";
import {
  canonicalExam,
  canonicalSubject,
  publicMockQuestion,
  type MockQuestion,
} from "@/lib/mock-exams";
import { isUuid } from "@/lib/institutional/contracts";
export const dynamic = "force-dynamic";
const reply = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: {
      "Cache-Control": "private, no-store, max-age=0",
      Vary: "Authorization, X-Institution-Id",
    },
  });
function failure(code?: string) {
  return reply(
    {
      error:
        code === "54000"
          ? "Your new-question or full-mock allowance is used. Review saved work for free, or return after the displayed WAT reset."
          : code === "P0002"
            ? "No approved questions are available for this selection. No allowance was used."
            : code === "42501"
              ? "This retail preview or attempt is unavailable."
              : code === "22023"
                ? "Choose a valid activity."
                : "Learning counters are unavailable. No new activity can start; please retry.",
    },
    code === "54000"
      ? 429
      : code === "P0002"
        ? 409
        : code === "42501"
          ? 403
          : code === "22023"
            ? 400
            : 503,
  );
}
export async function GET(request: Request) {
  if (!retailPreviewEnabled())
    return reply({ error: "Retail preview unavailable." }, 404);
  const gate = await requireUser(request);
  if (!gate.ok) return gate.response;
  if (request.headers.has("x-institution-id")) return failure("42501");
  try {
    const db = getSupabaseAdmin();
    const { data: context, error } = await db.rpc("retail_context", {
      p_uid: gate.uid,
    });
    if (error) return failure(error.code);
    if (!context?.enabled) return reply({ enabled: false });
    const query = new URL(request.url).searchParams,
      attempt = query.get("attempt");
    if(query.get("summary")==="true")return reply({context});
    if (attempt && !isUuid(attempt)) return failure("22023");
    const saved = await db.rpc("retail_saved", {
      p_uid: gate.uid,
      p_attempt: attempt,
    });
    if (saved.error) return failure(saved.error.code);
    return reply({
      context,
      ...(attempt ? { attempt: saved.data } : { history: saved.data }),
    });
  } catch {
    return failure();
  }
}
export async function POST(request: Request) {
  if (!retailPreviewEnabled())
    return reply({ error: "Retail preview unavailable." }, 404);
  const gate = await requireUser(request);
  if (!gate.ok) return gate.response;
  if (request.headers.has("x-institution-id")) return failure("42501");
  try {
    const reader = request.body?.getReader();
    if (!reader) return failure("22023");
    let size = 0;
    const chunks: Uint8Array[] = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 4096) {
        await reader.cancel();
        return reply({ error: "Request too large." }, 413);
      }
      chunks.push(value);
    }
    let body: Record<string, unknown>;
    try {
      body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      return failure("22023");
    }
    if (
      !body ||
      Array.isArray(body) ||
      typeof body !== "object" ||
      Object.keys(body).some(
        (k) => !["requestId", "exam", "subjects", "mode"].includes(k),
      ) ||
      !isUuid(body.requestId) ||
      typeof body.exam !== "string" ||
      !["full", "revision"].includes(String(body.mode)) ||
      !Array.isArray(body.subjects) ||
      body.subjects.length < 1 ||
      body.subjects.length > 4 ||
      body.subjects.some((s) => typeof s !== "string" || s.length > 80)
    )
      return failure("22023");
    const exam = canonicalExam(body.exam),
      subjects = [
        ...new Set((body.subjects as string[]).map(canonicalSubject)),
      ];
    if (!["WAEC", "JAMB", "NECO"].includes(exam)) return failure("22023");
    const { data, error } = await getSupabaseAdmin().rpc(
      "start_retail_attempt",
      {
        p_uid: gate.uid,
        p_request_id: body.requestId,
        p_exam: exam,
        p_subjects: subjects,
        p_mode: body.mode,
      },
    );
    if (error) return failure(error.code);
    return reply({
      ...data,
      mode: body.mode,
      exam,
      subjects,
      questions: (data.questions as MockQuestion[]).map(publicMockQuestion),
      label: null,
    });
  } catch {
    return failure();
  }
}
