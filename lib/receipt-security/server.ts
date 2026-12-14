import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { CheckoutFailure, boundedBody } from "@/lib/checkout/server";
import { RECEIPT_MAX_BYTES, RECEIPT_TYPES } from "@/lib/checkout/contracts";
import { receiptSecurityEnabled } from "./contracts";

export class QuarantineInputFailure extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

type IngressAction = "reserve" | "prepare" | "complete" | "read_reserve" | "read_release";
export async function receiptSecurityCommand(actor: string, action: IngressAction, id: string, payload: object) {
  if (!receiptSecurityEnabled()) throw new CheckoutFailure("55000");
  const { data, error } = await getSupabaseAdmin().rpc("receipt_security_command", {
    p_actor: actor, p_action: action, p_id: id, p_payload: payload,
  });
  if (error || data == null) throw new CheckoutFailure(error?.code || "unavailable");
  return data;
}

export async function quarantineUpload(request: Request, actor: string, order: string, id: string) {
  const mime = request.headers.get("content-type")?.split(";")[0] || "";
  const length = request.headers.get("content-length");
  const maxBytes = length == null ? RECEIPT_MAX_BYTES : Number(length);
  if (maxBytes > RECEIPT_MAX_BYTES)
    throw new QuarantineInputFailure("Receipts must be no larger than 5 MiB.", 413);
  if (!Number.isInteger(maxBytes) || maxBytes < 1 || !(RECEIPT_TYPES as readonly string[]).includes(mime))
    throw new QuarantineInputFailure("Choose a nonempty PNG, JPEG, WebP or PDF fixture.", 400);

  const reservation = await receiptSecurityCommand(actor, "reserve", id, { orderId: order, mime, maxBytes });
  // Object identity is idempotent; each actual body attempt gets its own shared
  // slot/byte charge. A retry cannot inflate the original immutable byte cap.
  const bodyId = randomUUID();
  await receiptSecurityCommand(actor, "read_reserve", bodyId, { assetId: id });
  try {
    let bytes: Buffer;
    try {
      bytes = await boundedBody(request, reservation.reserved_bytes, 30000);
    } catch (error) {
      const large = error instanceof Error && error.message === "too-large";
      throw new QuarantineInputFailure(
        large ? "Receipts must fit the reserved size." : "Receipt upload did not finish within its limits.",
        large ? 413 : 408,
      );
    }
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    if (!bytes.length) throw new QuarantineInputFailure("Choose a nonempty receipt fixture.", 400);
    if (reservation.sha256 && (reservation.sha256 !== sha256 || reservation.bytes !== bytes.length))
      throw new CheckoutFailure("22023");

    // No untrusted image/PDF decoding, rendering or scanning occurs here.
    const storage = getSupabaseAdmin().storage.from("checkout-receipts");
    if (reservation.state === "uploading") {
      await receiptSecurityCommand(actor, "prepare", id, { sha256, bytes: bytes.length });
      const result = await storage.upload(reservation.path, bytes, {
        contentType: mime, cacheControl: "0", upsert: false,
      });
      if (result.error) {
        const old = await storage.download(reservation.path);
        if (old.error || !old.data) throw new CheckoutFailure("55000");
        const prior = Buffer.from(await old.data.arrayBuffer());
        if (prior.length !== bytes.length || createHash("sha256").update(prior).digest("hex") !== sha256)
          throw new CheckoutFailure("22023");
      }
    }
    return await receiptSecurityCommand(actor, "complete", id, { sha256, bytes: bytes.length });
  } finally {
    // Unavailable cleanup retains the shared slot until audited recovery. Never
    // use a process-local fallback or refund the ingress byte allowance.
    await receiptSecurityCommand(actor, "read_release", bodyId, {}).catch(() => {});
  }
}

/** Independent of feature switches; unavailable legacy protection fails closed. */
export async function legacyReceiptBlocked(actor: string) {
  const { data, error } = await getSupabaseAdmin().rpc("receipt_security_legacy_status", { p_actor: actor });
  if (error || typeof data !== "boolean") throw new CheckoutFailure("55000");
  return data;
}
