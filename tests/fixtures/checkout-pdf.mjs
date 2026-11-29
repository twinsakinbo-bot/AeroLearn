import { deflateSync } from "node:zlib";
/** Correct-xref, compressed synthetic PDFs, including escaped action/file names. */
export function syntheticPdf({
  script = false,
  attachment = false,
  content = "BT /F1 12 Tf 20 720 Td (Synthetic receipt only) Tj ET",
} = {}) {
  const stream = (text, extra = "") => {
    const bytes = deflateSync(Buffer.from(text));
    return Buffer.concat([
      Buffer.from(
        `<< /Length ${bytes.length} /Filter /FlateDecode ${extra} >>\nstream\n`,
      ),
      bytes,
      Buffer.from("\nendstream"),
    ]);
  };
  const names = script
    ? "/Names << /Java#53cript << /Names [(synthetic) 6 0 R] >> >>"
    : attachment
      ? "/Names << /Embedded#46iles << /Names [(synthetic.txt) 6 0 R] >> >>"
      : "";
  const objects = [
    `<< /Type /Catalog /Pages 2 0 R ${names} >>`,
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
    stream(content),
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  if (script)
    objects.push(
      "<< /S /Java#53cript /J#53 7 0 R >>",
      stream("app.alert('SYNTHETIC ONLY');"),
    );
  if (attachment)
    objects.push(
      "<< /Type /Filespec /F (synthetic.txt) /EF << /F 7 0 R >> >>",
      stream("Synthetic attachment only", "/Type /Embedded#46ile"),
    );
  const chunks = [Buffer.from("%PDF-1.7\n")],
    offsets = [0];
  for (const [index, object] of objects.entries()) {
    offsets.push(Buffer.concat(chunks).length);
    chunks.push(
      Buffer.from(`${index + 1} 0 obj\n`),
      Buffer.isBuffer(object) ? object : Buffer.from(object),
      Buffer.from("\nendobj\n"),
    );
  }
  const xref = Buffer.concat(chunks).length;
  chunks.push(
    Buffer.from(
      `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets
        .slice(1)
        .map((n) => `${String(n).padStart(10, "0")} 00000 n \n`)
        .join(
          "",
        )}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`,
    ),
  );
  return Buffer.concat(chunks);
}
