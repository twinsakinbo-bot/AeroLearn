/**
 * Unsigned Cloudinary uploads, shared by chat attachments and profile photos.
 *
 * The cloud name is read from the public build-time value
 * `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` through literal `process.env.NEXT_PUBLIC_…`
 * member access so Next.js inlines it into the browser bundle. There is
 * deliberately no hardcoded fallback cloud: if the environment is not
 * configured, uploads fail with a plain message instead of posting to
 * someone else's cloud.
 */

export type UploadKind = "image" | "video"

/** The unsigned preset set up in the Cloudinary console. Not a secret: it is
 *  sent in plain text with every upload. Overridable with
 *  `NEXT_PUBLIC_CLOUDINARY_PRESET`. */
const DEFAULT_UPLOAD_PRESET = "aerolearn_avatars"

export class UploadNotConfiguredError extends Error {
  constructor() {
    super("Uploads are not switched on yet. Try again later.")
    this.name = "UploadNotConfiguredError"
  }
}

export class UploadFailedError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "UploadFailedError"
  }
}

export function cloudinaryConfig(): { cloudName: string; preset: string } | null {
  const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME?.trim() ?? ""
  if (!cloudName) return null
  const preset = process.env.NEXT_PUBLIC_CLOUDINARY_PRESET?.trim() || DEFAULT_UPLOAD_PRESET
  return { cloudName, preset }
}

export type UploadOptions = {
  /** Cloudinary folder, e.g. `avatars/<uid>`. */
  folder?: string
  /** Filename to send for the file; defaults to the Blob's own name. */
  filename?: string
  fetcher?: typeof fetch
}

/** Upload a file with the unsigned preset and return its secure URL. */
export async function uploadToCloudinary(
  file: Blob,
  kind: UploadKind = "image",
  options: UploadOptions = {},
): Promise<string> {
  const config = cloudinaryConfig()
  if (!config) throw new UploadNotConfiguredError()

  const form = new FormData()
  if (options.filename) form.append("file", file, options.filename)
  else form.append("file", file)
  form.append("upload_preset", config.preset)
  if (options.folder) form.append("folder", options.folder)

  const fetcher = options.fetcher ?? fetch
  let res: Response
  try {
    res = await fetcher(`https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/${kind}/upload`, {
      method: "POST",
      body: form,
    })
  } catch {
    throw new UploadFailedError("Could not reach the upload service. Check your connection and try again.")
  }

  const data = (await res.json().catch(() => null)) as { secure_url?: unknown; error?: { message?: unknown } } | null
  if (!res.ok) {
    const detail = typeof data?.error?.message === "string" ? data.error.message : ""
    throw new UploadFailedError(detail || "The upload failed. Try again.")
  }
  if (!data || typeof data.secure_url !== "string" || !data.secure_url) {
    throw new UploadFailedError("The upload did not return a file URL.")
  }
  return data.secure_url
}
