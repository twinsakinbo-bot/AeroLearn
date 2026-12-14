"use client";
import { useEffect, useRef, useState } from "react";

/** Render local PDF pixels only. Never execute document actions or annotations. */
export default function PdfPreview({ file }: { file: File }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState("Loading PDF preview…");
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    let task: ReturnType<typeof import("pdfjs-dist").getDocument> | undefined;
    let rendering: import("pdfjs-dist").RenderTask | undefined;
    setReady(false);
    setStatus("Loading PDF preview…");
    void (async () => {
      try {
        const pdf = await import("pdfjs-dist");
        if (!live) return;
        pdf.GlobalWorkerOptions.workerSrc = new URL(
          "pdfjs-dist/build/pdf.worker.min.mjs",
          import.meta.url,
        ).toString();
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (!live) return;
        task = pdf.getDocument({
          data: bytes,
          enableXfa: false,
          useWorkerFetch: false,
          useSystemFonts: true,
          maxImageSize: 40000000,
          stopAtErrors: true,
        });
        const document = await task.promise;
        if (!live) return;
        if (document.numPages < 1 || document.numPages > 20)
          throw Error("pages");
        const page = await document.getPage(1);
        if (!live || !canvas.current) return;
        const viewport = page.getViewport({
          scale: Math.min(1.25, 650 / page.getViewport({ scale: 1 }).width),
        });
        const target = canvas.current;
        target.width = Math.ceil(viewport.width);
        target.height = Math.ceil(viewport.height);
        rendering = page.render({
          canvas: target,
          viewport,
          annotationMode: pdf.AnnotationMode.DISABLE,
        });
        await rendering.promise;
        if (live) {
          setReady(true);
          setStatus(`PDF receipt preview · page 1 of ${document.numPages}`);
        }
      } catch {
        if (live)
          setStatus(
            "This PDF cannot be previewed. Choose a plain, readable PDF with up to 20 pages.",
          );
      }
    })();
    return () => {
      live = false;
      rendering?.cancel();
      void task?.destroy().catch(() => {});
    };
  }, [file]);
  return (
    <div>
      <p role="status" className="mb-3 text-body-sm">
        {status}
      </p>
      <canvas
        ref={canvas}
        aria-label="Rendered PDF receipt preview"
        role="img"
        data-ready={ready}
        className={`max-h-96 w-full rounded-lg border border-hairline bg-white object-contain ${ready ? "" : "hidden"}`}
      />
    </div>
  );
}
