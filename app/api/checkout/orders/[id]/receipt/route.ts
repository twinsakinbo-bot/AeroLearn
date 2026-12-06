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
import { quarantineUpload, QuarantineInputFailure } from "@/lib/receipt-security/server";
import { receiptSecurityEnabled, SIMULATED_NOTICE } from "@/lib/receipt-security/contracts";
import { createHash } from "node:crypto";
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
    const order = await checkoutCommand(gate.uid, "get", id);
    if (order.receipt_security?.required) {
      if (!receiptSecurityEnabled())
        return checkoutReply({ error: "Receipt processing is paused. Quarantine access remains protected." }, 503);
      return checkoutReply(await quarantineUpload(request, gate.uid, id, receiptId));
    }
    if (receiptSecurityEnabled())
      return checkoutReply({ error: "Explicit synthetic foundation enrollment is required." }, 403);
  } catch (e) {
    if (e instanceof QuarantineInputFailure)
      return checkoutReply({ error: e.message }, e.status);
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
    if (r.simulated && !receiptSecurityEnabled())
      return checkoutReply({ error: "Synthetic fixture access is paused." }, 503);
    const download = await getSupabaseAdmin()
      .storage.from(r.bucket || "checkout-receipts")
      .download(r.path);
    if (download.error || !download.data) throw Error("storage");
    const bytes = Buffer.from(await download.data.arrayBuffer());
    if (bytes.length !== r.bytes || createHash("sha256").update(bytes).digest("hex") !== r.sha256)
      throw Error("Receipt digest mismatch");
    return new Response(bytes, {
      headers: {
        "Content-Type": r.mime,
        "Content-Length": String(r.bytes),
        "Content-Disposition": `attachment; filename="${r.simulated ? "SIMULATED-NOT-A-RECEIPT" : "receipt"}-${r.revision}.${r.mime === "application/pdf" ? "pdf" : r.mime.split("/")[1]}"`,
        ...(r.simulated ? { "X-Receipt-Screening": SIMULATED_NOTICE } : {}),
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
