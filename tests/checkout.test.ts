import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { jsPDF } from "jspdf";
import {
  checkoutPreviewEnabled,
  RECEIPT_MAX_BYTES,
} from "../lib/checkout/contracts";
import { validateReceipt } from "../lib/checkout/receipt-validation";
const local = {
  RETAIL_ENTITLEMENTS_PREVIEW_ENABLED: "true",
  RETAIL_PREVIEW_MODE: "synthetic",
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:59321",
  CHECKOUT_PREVIEW_ENABLED: "true",
  CHECKOUT_PREVIEW_MODE: "synthetic",
  NEXT_PUBLIC_SITE_URL: "http://127.0.0.1:4336",
};
test("checkout needs every synthetic preview gate and loopback backend/site", () => {
  assert.equal(checkoutPreviewEnabled({}), false);
  assert.equal(checkoutPreviewEnabled(local), true);
  for (const key of Object.keys(local))
    assert.equal(checkoutPreviewEnabled({ ...local, [key]: "" }), false, key);
  for (const url of [
    "https://production.example",
    "http://localhost.evil.test",
    "file:///tmp/test",
  ])
    assert.equal(
      checkoutPreviewEnabled({ ...local, NEXT_PUBLIC_SITE_URL: url }),
      false,
    );
  for (const key of ["VERCEL_ENV", "VERCEL_URL"])
    assert.equal(checkoutPreviewEnabled({ ...local, [key]: "preview" }), false);
});
for (const format of ["png", "jpeg", "webp"] as const)
  test(`receipt validates complete ${format} bytes and detects MIME spoofing`, async () => {
    const bytes = await sharp({
      create: { width: 80, height: 40, channels: 3, background: "white" },
    })
      .toFormat(format)
      .toBuffer();
    const mime = `image/${format}`;
    const result = await validateReceipt(bytes, mime);
    assert.equal(result.bytes, bytes.length);
    assert.match(result.sha256, /^[a-f0-9]{64}$/);
    await assert.rejects(
      validateReceipt(bytes, format === "png" ? "image/jpeg" : "image/png"),
    );
    await assert.rejects(validateReceipt(bytes.subarray(0, 25), mime));
  });
test("receipt rejects empty, oversized, SVG and corrupt images", async () => {
  for (const bytes of [
    Buffer.alloc(0),
    Buffer.alloc(RECEIPT_MAX_BYTES + 1),
    Buffer.from("not a receipt"),
  ])
    await assert.rejects(validateReceipt(bytes, "image/png"));
  await assert.rejects(
    validateReceipt(
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
      "image/svg+xml",
    ),
  );
});
test("receipt accepts plain PDF and rejects malformed, active or excessive PDF pages", async () => {
  const pdf = new jsPDF();
  pdf.text("Synthetic receipt only", 10, 10);
  const bytes = Buffer.from(pdf.output("arraybuffer"));
  assert.equal(
    (await validateReceipt(bytes, "application/pdf")).bytes,
    bytes.length,
  );
  await assert.rejects(
    validateReceipt(
      Buffer.from("%PDF-1.7\nnot valid\n%%EOF"),
      "application/pdf",
    ),
  );
  await assert.rejects(
    validateReceipt(
      Buffer.concat([bytes, Buffer.from("/JavaScript")]),
      "application/pdf",
    ),
  );
  for (let n = 1; n < 21; n++) pdf.addPage();
  await assert.rejects(
    validateReceipt(Buffer.from(pdf.output("arraybuffer")), "application/pdf"),
  );
});
