import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { jsPDF } from "jspdf";
import { validateReceipt } from "../lib/checkout/receipt-validation";
import {
  createPdfValidator,
  ReceiptValidationUnavailable,
} from "../lib/checkout/pdf-validation";
import { syntheticPdf } from "./fixtures/checkout-pdf.mjs";

test("maintained PDF parsing accepts compressed receipts without altering original bytes", async () => {
  const bytes = syntheticPdf(),
    original = Buffer.from(bytes);
  const result = await validateReceipt(bytes, "application/pdf");
  assert.deepEqual(bytes, original);
  assert.equal(
    result.sha256,
    createHash("sha256").update(original).digest("hex"),
  );
});
test("structural PDF checks reject escaped names/compressed actions and embedded files", async () => {
  for (const options of [{ script: true }, { attachment: true }]) {
    const bytes = syntheticPdf(options);
    assert.equal(
      /\/(JavaScript|JS|EmbeddedFile)\b/.test(bytes.toString("latin1")),
      false,
      "Must exercise the parser, not the literal marker screen",
    );
    await assert.rejects(validateReceipt(bytes, "application/pdf"));
  }
});
test("PDF content work is bounded after decompression", async () => {
  const bytes = syntheticPdf({ content: "q\nQ\n".repeat(30000) });
  assert.ok(
    bytes.length < 5000,
    "Small compressed inputs can contain expensive content",
  );
  await assert.rejects(validateReceipt(bytes, "application/pdf"));
});
test("valid 20-page PDFs remain supported", async () => {
  const document = new jsPDF();
  document.text("Synthetic receipt", 10, 10);
  for (let n = 1; n < 20; n++) {
    document.addPage();
    document.text("Synthetic continuation", 10, 10);
  }
  await validateReceipt(
    Buffer.from(document.output("arraybuffer")),
    "application/pdf",
  );
});
test(
  "a stalled parser is terminated by its parent deadline and releases admission",
  { timeout: 6000 },
  async () => {
    const validate = createPdfValidator({
      workerUrl: new URL("./fixtures/pdf-budget-worker.mjs", import.meta.url),
      timeoutMs: 1500,
      maxConcurrent: 1,
    });
    const started = performance.now();
    const stalled = validate(Buffer.from([1]));
    await assert.rejects(
      validate(Buffer.from([0])),
      ReceiptValidationUnavailable,
    );
    await assert.rejects(stalled, /within the receipt limits/);
    assert.ok(performance.now() - started < 4000);
    await validate(Buffer.from([0]));
  },
);
test(
  "worker heap exhaustion and startup failure fail closed without killing the API process",
  { timeout: 10000 },
  async () => {
    const validate = createPdfValidator({
      workerUrl: new URL("./fixtures/pdf-budget-worker.mjs", import.meta.url),
      timeoutMs: 3000,
      maxConcurrent: 1,
    });
    await assert.rejects(validate(Buffer.from([2])));
    await validate(Buffer.from([0]));
    const missing = createPdfValidator({
      workerUrl: new URL("./fixtures/does-not-exist.mjs", import.meta.url),
    });
    await assert.rejects(
      missing(Buffer.from([0])),
      ReceiptValidationUnavailable,
    );
  },
);
