import { createHash } from "node:crypto";
import sharp from "sharp";
import { RECEIPT_MAX_BYTES, RECEIPT_TYPES } from "./contracts";
import { validatePdfReceipt } from "./pdf-validation";
/** Validate complete image decoding / bounded PDF parsing; store original bytes. */
export async function validateReceipt(bytes: Buffer, mime: string) {
  if (!bytes.length || bytes.length > RECEIPT_MAX_BYTES)
    throw new Error("Choose a receipt up to 5 MiB.");
  if (!(RECEIPT_TYPES as readonly string[]).includes(mime))
    throw new Error("Use PNG, JPEG, WebP or PDF.");
  if (mime === "application/pdf") {
    if (
      !bytes.subarray(0, 8).toString("ascii").startsWith("%PDF-") ||
      !bytes.subarray(-1024).toString("latin1").includes("%%EOF") ||
      /\/(JavaScript|JS|Launch|EmbeddedFile|RichMedia|XFA)\b/.test(
        bytes.toString("latin1"),
      )
    )
      throw new Error(
        "Choose a plain, valid PDF receipt without active content.",
      );
    // The marker check is only a cheap screen; structural parsing is mandatory.
    await validatePdfReceipt(bytes);
  } else {
    try {
      const image = sharp(bytes, {
        limitInputPixels: 40000000,
        failOn: "warning",
      }).timeout({ seconds: 5 });
      const m = await image.metadata();
      if (
        m.format !==
          (
            {
              "image/png": "png",
              "image/jpeg": "jpeg",
              "image/webp": "webp",
            } as Record<string, string>
          )[mime] ||
        (m.pages || 1) !== 1
      )
        throw Error("format");
      await image.raw().toBuffer();
    } catch {
      throw new Error(
        "The image could not be validated. Use a single PNG, JPEG or WebP image up to 40 megapixels.",
      );
    }
  }
  return {
    mime,
    bytes: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
}
