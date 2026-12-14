/** Only typed metadata reaches finance. Never copy arbitrary headers or error text. */
export type ProviderObservation = {
  provider_refs?: Record<string, string>;
  model_evidence?: Record<string, string>;
  model_mismatch?: boolean;
  model_complete?: boolean;
};
export type ObserveProvider = (
  observation: ProviderObservation,
) => Promise<void>;
export function opaqueProviderReference(value: unknown): string | undefined {
  return typeof value === "string" &&
    (/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(
      value,
    ) ||
      /^(?:chatcmpl|cmpl|req|resp|coarena)[-_][A-Za-z0-9]{8,96}$/.test(value) ||
      /^[0-9a-fA-F]{32,64}$/.test(value))
    ? value
    : undefined;
}
const referenceHeaders = [
  "x-coarena-request-id",
  "x-request-id",
  "request-id",
] as const;
const modelHeaders = [
  "x-coarena-model",
  "x-coarena-substituted-from",
  "x-coarena-substituted-to",
] as const;
export function headerObservation(
  headers: Headers,
  approvedModel: string,
): ProviderObservation {
  const refs: Record<string, string> = {},
    models: Record<string, string> = {};
  let mismatch = false;
  for (const key of referenceHeaders) {
    const value = opaqueProviderReference(headers.get(key));
    if (value) refs[key] = value;
  }
  for (const key of modelHeaders)
    if (headers.has(key)) {
      const value = headers.get(key);
      if (value === approvedModel) models[key] = approvedModel;
      else mismatch = true;
    }
  // Any announced substitution is outside the exact-model pricing contract.
  if (
    [
      "x-coarena-substituted-from",
      "x-coarena-substituted-to",
      "x-coarena-substitution-reason",
    ].some((k) => headers.has(k))
  )
    mismatch = true;
  return {
    provider_refs: refs,
    model_evidence: models,
    model_mismatch: mismatch,
  };
}
export function bodyObservation(
  body: unknown,
  approvedModel: string,
): ProviderObservation {
  if (!body || typeof body !== "object" || Array.isArray(body)) return {};
  const b = body as Record<string, unknown>,
    id = opaqueProviderReference(b.id),
    models: Record<string, string> = {};
  let mismatch = false;
  if (Object.prototype.hasOwnProperty.call(b, "model")) {
    if (b.model === approvedModel) models["body-model"] = approvedModel;
    else mismatch = true;
  }
  return {
    provider_refs: id ? { "body-id": id } : {},
    model_evidence: models,
    model_mismatch: mismatch,
  };
}
export async function readProviderResponse(
  response: Response,
  approvedModel: string,
  observe: ObserveProvider,
) {
  // Persist header correlation before the first body read, including delayed/failed bodies.
  await observe(headerObservation(response.headers, approvedModel));
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Provider body unavailable");
  let bytes = 0;
  const chunks: Uint8Array[] = [];
  while (true) {
    const r = await reader.read();
    if (r.done) break;
    bytes += r.value.byteLength;
    if (bytes > 2097152) {
      void reader.cancel();
      throw new Error("Provider body exceeded bound");
    }
    chunks.push(r.value);
  }
  // JSON/parser diagnostics stay inside the broker and are never propagated/logged.
  return {
    body: JSON.parse(Buffer.concat(chunks).toString("utf8")),
    ok: response.ok,
    status: response.status,
  };
}
