import "server-only";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
export const checkoutReply = (body: unknown, status = 200) =>
  Response.json(body, {
    status,
    headers: {
      "Cache-Control": "private, no-store, max-age=0",
      Vary: "Authorization",
      "X-Content-Type-Options": "nosniff",
    },
  });
export class CheckoutFailure extends Error {
  constructor(public code: string) {
    super("Checkout request could not complete");
  }
}
export async function checkoutCommand(
  actor: string,
  action: string,
  order: string | null = null,
  payload = {},
): Promise<any> {
  const { data, error } = await getSupabaseAdmin().rpc("checkout_command", {
    p_actor: actor,
    p_action: action,
    p_order: order,
    p_payload: payload,
  });
  if (error || data == null)
    throw new CheckoutFailure(error?.code || "unavailable");
  return data;
}
export function checkoutFailure(error: unknown) {
  const code = error instanceof CheckoutFailure ? error.code : "unavailable";
  return checkoutReply(
    {
      error:
        code === "42501"
          ? "This checkout or order is unavailable for your account."
          : code === "23505"
            ? "That verified bank transaction is already recorded. Nothing was activated twice."
            : code === "22023"
              ? "This action does not match the current order. Refresh its status and check the details."
              : code === "54000"
                ? "The current submission limit has been reached. Please contact support."
                : "Checkout is temporarily unavailable. Your saved order and receipt have been retained. Try again.",
    },
    code === "42501"
      ? 403
      : ["23505", "22023"].includes(code)
        ? 409
        : code === "54000"
          ? 429
          : 503,
  );
}
export async function boundedBody(
  request: Request,
  max: number,
): Promise<Buffer> {
  if (Number(request.headers.get("content-length")) > max)
    throw new Error("too-large");
  const reader = request.body?.getReader();
  if (!reader) throw new Error("empty");
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      throw new Error("too-large");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}
