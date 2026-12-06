/** Local maintained PDF.js parser. No rendering, scripting, OCR or external I/O.
 * This worker is a resource boundary, NOT a malware sandbox or sanitizer.
 */
import { parentPort, workerData } from "node:worker_threads";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
const require = createRequire(import.meta.url);
let pdf;
try {
  pdf = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdf.GlobalWorkerOptions.workerSrc = pathToFileURL(
    require.resolve("pdfjs-dist/legacy/build/pdf.worker.mjs"),
  ).href;
} catch {
  parentPort.postMessage("unavailable");
}
if (pdf) {
  let loading;
  const present = (value) =>
    value instanceof Map
      ? value.size > 0
      : !!value && Object.keys(value).length > 0;
  try {
    if (
      !(workerData instanceof Uint8Array) ||
      workerData.byteLength < 1 ||
      workerData.byteLength > 5242880
    )
      throw Error("input");
    loading = pdf.getDocument({
      data: workerData,
      stopAtErrors: true,
      enableXfa: false,
      useSystemFonts: false,
      disableFontFace: true,
      useWorkerFetch: false,
      useWasm: false,
      isOffscreenCanvasSupported: false,
      isImageDecoderSupported: false,
      maxImageSize: 40000000,
      verbosity: pdf.VerbosityLevel.ERRORS,
      standardFontDataUrl:
        path.join(
          path.dirname(require.resolve("pdfjs-dist/package.json")),
          "standard_fonts",
        ) + path.sep,
    });
    const document = await loading.promise;
    if (document.numPages < 1 || document.numPages > 20) throw Error("pages");
    const { info } = await document.getMetadata();
    if (
      info.IsXFAPresent ||
      document.isPureXfa ||
      present(await document.getJSActions()) ||
      present(await document.getAttachments())
    )
      throw Error("active");
    const fields = await document.getFieldObjects();
    if (
      fields &&
      (fields.size > 256 ||
        [...fields.values()].some((items) =>
          items.some((field) => present(field.actions)),
        ))
    )
      throw Error("fields");
    let operators = 0,
      characters = 0;
    for (let index = 1; index <= document.numPages; index++) {
      const page = await document.getPage(index);
      const [x1, y1, x2, y2] = page.view;
      if (
        ![x1, y1, x2, y2].every(Number.isFinite) ||
        Math.abs(x2 - x1) > 20000 ||
        Math.abs(y2 - y1) > 20000
      )
        throw Error("geometry");
      if (present(await page.getJSActions())) throw Error("actions");
      const annotations = await page.getAnnotations();
      if (
        annotations.length > 256 ||
        annotations.some(
          (a) =>
            present(a.actions) ||
            a.annotationType === pdf.AnnotationType.FILEATTACHMENT,
        )
      )
        throw Error("annotations");
      const list = await page.getOperatorList({
        annotationMode: pdf.AnnotationMode.DISABLE,
      });
      operators += list.fnArray.length;
      if (operators > 50000) throw Error("operators");
      const text = await page.getTextContent();
      for (const item of text.items)
        if ("str" in item) characters += item.str.length;
      if (characters > 250000) throw Error("text");
      page.cleanup();
    }
    parentPort.postMessage("valid");
  } catch {
    parentPort.postMessage("invalid");
  } finally {
    await loading?.destroy().catch(() => {});
  }
}
