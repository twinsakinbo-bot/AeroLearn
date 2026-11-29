import { requireUser } from "@/lib/api-auth";
import {
  checkoutPreviewEnabled,
  RECEIPT_MAX_BYTES,
} from "@/lib/checkout/contracts";
import {
  boundedBody,
  checkoutCommand,
  checkoutFailure,
  checkoutReply,
} from "@/lib/checkout/server";
import { validateReceipt } from "@/lib/checkout/receipt-validation";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { isUuid } from "@/lib/institutional/contracts";
import { enforceSharedRateLimit } from "@/lib/shared-rate-limit";
import { ReceiptValidationUnavailable } from "@/lib/checkout/pdf-validation";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!checkoutPreviewEnabled())
    return checkoutReply({ error: "Checkout unavailable." }, 404);
  const gate = await requireUser(request);
  if (!gate.ok) return gate.response;
  const { id } = await params,
    receiptId = request.headers.get("x-upload-id");
  if (!isUuid(id) || !isUuid(receiptId))
    return checkoutReply({ error: "Choose a valid upload." }, 400);
  // Enforced across instances and restarts, before body buffering or decoding.
  // A counter outage fails closed; there is no process-local fallback.
  const accountLimit = await enforceSharedRateLimit(
    "checkout-upload",
    gate.uid,
    { max: 20, windowMs: 60000 },
  );
  if (accountLimit) return accountLimit;
  const globalLimit = await enforceSharedRateLimit(
    "checkout-upload-global",
    "checkout-preview",
    { max: 120, windowMs: 60000 },
  );
  if (globalLimit) return globalLimit;
  try {
    await checkoutCommand(gate.uid, "get", id);
  } catch (e) {
    return checkoutFailure(e);
  }
  let bytes: Buffer, info: Awaited<ReturnType<typeof validateReceipt>>;
  try {
    bytes = await boundedBody(request, RECEIPT_MAX_BYTES);
    info = await validateReceipt(
      bytes,
      request.headers.get("content-type")?.split(";")[0] || "",
    );
  } catch (e) {
    if (e instanceof ReceiptValidationUnavailable)
      return checkoutReply({ error: e.message }, 503);
    return checkoutReply(
      {
        error:
          e instanceof Error && e.message === "too-large"
            ? "Receipts must be no larger than 5 MiB."
            : e instanceof Error
              ? e.message
              : "Choose a valid receipt.",
      },
      e instanceof Error && e.message === "too-large" ? 413 : 400,
    );
  }
  try {
    const reserved = await checkoutCommand(gate.uid, "reserve_receipt", id, {
      receiptId,
      ...info,
    });
    if (reserved.state !== "ready") {
      const storage = getSupabaseAdmin().storage.from("checkout-receipts");
      const uploaded = await storage.upload(reserved.path, bytes, {
        contentType: info.mime,
        cacheControl: "0",
        upsert: false,
      });
      if (uploaded.error) {
        // A lost response may leave the exact immutable object in place.
        const existing = await storage.download(reserved.path);
        if (existing.error || !existing.data) throw Error("storage");
        const recovered = await validateReceipt(
          Buffer.from(await existing.data.arrayBuffer()),
          info.mime,
        );
        if (recovered.sha256 !== info.sha256 || recovered.bytes !== info.bytes)
          throw Error("storage");
      }
    }
    return checkoutReply(
      await checkoutCommand(gate.uid, "finish_receipt", id, { receiptId }),
    );
  } catch (e) {
    return checkoutFailure(e);
  }
}
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!checkoutPreviewEnabled())
    return checkoutReply({ error: "Checkout unavailable." }, 404);
  const gate = await requireUser(request);
  if (!gate.ok) return gate.response;
  const { id } = await params,
    receiptId = new URL(request.url).searchParams.get("revision");
  if (!isUuid(id) || !isUuid(receiptId))
    return checkoutReply({ error: "Choose a valid receipt." }, 400);
  try {
    const r = await checkoutCommand(gate.uid, "receipt_read", id, {
      receiptId,
    });
    const download = await getSupabaseAdmin()
      .storage.from("checkout-receipts")
      .download(r.path);
    if (download.error || !download.data) throw Error("storage");
    return new Response(download.data, {
      headers: {
        "Content-Type": r.mime,
        "Content-Length": String(r.bytes),
        "Content-Disposition": `attachment; filename="receipt-${r.revision}.${r.mime === "application/pdf" ? "pdf" : r.mime.split("/")[1]}"`,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        Vary: "Authorization",
      },
    });
  } catch (e) {
    return checkoutFailure(e);
  }
}
