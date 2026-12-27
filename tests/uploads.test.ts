import assert from "node:assert/strict"
import { test } from "node:test"

import {
  cloudinaryConfig,
  UploadFailedError,
  UploadNotConfiguredError,
  uploadToCloudinary,
} from "../lib/uploads"

function withEnv(vars: Record<string, string | undefined>, run: () => Promise<void>) {
  const saved: Record<string, string | undefined> = {}
  for (const key of Object.keys(vars)) {
    saved[key] = process.env[key]
    if (vars[key] === undefined) delete process.env[key]
    else process.env[key] = vars[key]
  }
  return run().finally(() => {
    for (const key of Object.keys(saved)) {
      if (saved[key] === undefined) delete process.env[key]
      else process.env[key] = saved[key]
    }
  })
}

test("uploads refuse to run without a configured cloud name", async () => {
  await withEnv({ NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME: undefined, NEXT_PUBLIC_CLOUDINARY_PRESET: undefined }, async () => {
    assert.equal(cloudinaryConfig(), null)
    let called = false
    await assert.rejects(
      uploadToCloudinary(new Blob(["x"], { type: "image/png" }), "image", {
        fetcher: (async () => {
          called = true
          return new Response("{}")
        }) as typeof fetch,
      }),
      UploadNotConfiguredError,
    )
    assert.equal(called, false)
  })
})

test("uploads post to the configured cloud with the preset and return the secure URL", async () => {
  await withEnv({ NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME: "demo-cloud", NEXT_PUBLIC_CLOUDINARY_PRESET: undefined }, async () => {
    let seenUrl = ""
    let seenForm: FormData | null = null
    const fetcher = (async (url: RequestInfo | URL, init?: RequestInit) => {
      seenUrl = String(url)
      seenForm = init?.body as FormData
      return Response.json({ secure_url: "https://res.cloudinary.com/demo-cloud/image/upload/v1/a.png" })
    }) as typeof fetch

    const url = await uploadToCloudinary(new Blob(["abc"], { type: "image/png" }), "image", {
      filename: "a.png",
      folder: "avatars/u1",
      fetcher,
    })
    assert.equal(url, "https://res.cloudinary.com/demo-cloud/image/upload/v1/a.png")
    assert.equal(seenUrl, "https://api.cloudinary.com/v1_1/demo-cloud/image/upload")
    const form = seenForm as unknown as FormData
    assert.equal(form.get("upload_preset"), "aerolearn_avatars")
    assert.equal(form.get("folder"), "avatars/u1")
    assert.ok(form.get("file"))
  })
})

test("uploads surface the provider message when the request fails", async () => {
  await withEnv({ NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME: "demo-cloud" }, async () => {
    const fetcher = (async () =>
      Response.json({ error: { message: "Upload preset not found" } }, { status: 400 })) as typeof fetch
    await assert.rejects(
      uploadToCloudinary(new Blob(["abc"]), "image", { fetcher }),
      (error: unknown) =>
        error instanceof UploadFailedError && /Upload preset not found/.test(error.message),
    )
  })
})

test("uploads report a network failure without leaking the raw error", async () => {
  await withEnv({ NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME: "demo-cloud" }, async () => {
    const fetcher = (async () => {
      throw new TypeError("Failed to fetch")
    }) as typeof fetch
    await assert.rejects(
      uploadToCloudinary(new Blob(["abc"]), "video", { fetcher }),
      (error: unknown) => error instanceof UploadFailedError && /connection/i.test(error.message),
    )
  })
})
