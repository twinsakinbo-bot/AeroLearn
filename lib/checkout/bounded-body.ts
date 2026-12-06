/** Bounded raw stream reading only; never parses receipt content. */
export async function boundedBody(
  request: Request,
  max: number,
  timeoutMs = 30000,
): Promise<Buffer> {
  if (Number(request.headers.get("content-length")) > max)
    throw new Error("too-large");
  const reader = request.body?.getReader();
  if (!reader) throw new Error("empty");
  const chunks: Uint8Array[] = [];
  let size = 0;
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (Date.now() >= deadline) {
      void reader.cancel().catch(() => {});
      throw new Error("Upload timed out.");
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const { done, value } = await Promise.race([
      reader.read(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error("Upload timed out."));
          void reader.cancel().catch(() => {});
        }, Math.max(0, deadline - Date.now()));
      }),
    ]).finally(() => clearTimeout(timer));
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      void reader.cancel().catch(() => {});
      throw new Error("too-large");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}
