import { Worker } from "node:worker_threads";
import { pathToFileURL } from "node:url";
import path from "node:path";

export class ReceiptValidationUnavailable extends Error {
  constructor() {
    super("Receipt validation is busy or unavailable. Please retry shortly.");
  }
}
const invalid = () =>
  new Error(
    "The PDF could not be validated within the receipt limits. Use a plain PDF with up to 20 pages.",
  );
export const PDF_VALIDATION_BUDGET = Object.freeze({
  timeoutMs: 5000,
  maxConcurrent: 2,
  heapMb: 96,
  youngHeapMb: 8,
  stackMb: 4,
});

/** Parent-enforced deadline and bounded admission; no parser runs on the API thread.
 * V8 heap limits do not cover all native/ArrayBuffer memory: see production gates.
 * The configurable worker URL/deadline are internal test seams, never request input.
 */
export function createPdfValidator({
  workerUrl = pathToFileURL(
    path.join(process.cwd(), "lib/checkout/pdf-validation-worker.mjs"),
  ),
  timeoutMs = PDF_VALIDATION_BUDGET.timeoutMs,
  maxConcurrent = PDF_VALIDATION_BUDGET.maxConcurrent,
}: { workerUrl?: URL; timeoutMs?: number; maxConcurrent?: number } = {}) {
  let active = 0;
  return (bytes: Buffer): Promise<void> => {
    if (active >= maxConcurrent)
      return Promise.reject(new ReceiptValidationUnavailable());
    active++;
    return new Promise((resolve, reject) => {
      let worker: Worker;
      try {
        const data = new Uint8Array(bytes);
        worker = new Worker(workerUrl, {
          workerData: data,
          transferList: [data.buffer],
          env: {},
          execArgv: [],
          resourceLimits: {
            maxOldGenerationSizeMb: PDF_VALIDATION_BUDGET.heapMb,
            maxYoungGenerationSizeMb: PDF_VALIDATION_BUDGET.youngHeapMb,
            stackSizeMb: PDF_VALIDATION_BUDGET.stackMb,
          },
          stdout: true,
          stderr: true,
        });
        // Parser diagnostics can include document content. Never forward them.
        worker.stdout?.resume();
        worker.stderr?.resume();
      } catch {
        active--;
        reject(new ReceiptValidationUnavailable());
        return;
      }
      let settled = false;
      const finish = (error?: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        worker.removeAllListeners();
        void worker
          .terminate()
          .catch(() => {})
          .finally(() => {
            active--;
            if (error) reject(error);
            else resolve();
          });
      };
      const timer = setTimeout(() => finish(invalid()), timeoutMs);
      worker.once("message", (message) => {
        if (message === "valid") finish();
        else
          finish(
            message === "invalid"
              ? invalid()
              : new ReceiptValidationUnavailable(),
          );
      });
      worker.once("error", (error) =>
        finish(
          (error as NodeJS.ErrnoException).code === "ERR_WORKER_OUT_OF_MEMORY"
            ? invalid()
            : new ReceiptValidationUnavailable(),
        ),
      );
      worker.once("exit", () => finish(new ReceiptValidationUnavailable()));
    });
  };
}
export const validatePdfReceipt = createPdfValidator();
