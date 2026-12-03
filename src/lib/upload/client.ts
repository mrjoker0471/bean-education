// ─── Shared low-level upload client foundation (UPLOAD-FOUNDATION-1) ──────────
//
// Contract-preserving extraction of the mechanics that the three upload flows
// (materials XHR-progress, expert evidence fetch-FormData, PYQ JSON import)
// historically duplicated. This module owns TRANSPORT + PARSING PRIMITIVES
// only. Policy stays at the flow layer and must never move here:
//   • auth wiring (materials: guestId-as-identity; evidence: session cookie;
//     PYQ: session + sameOrigin + curator role) — untouched,
//   • response interpretation (materials' strict `documentId` predicate,
//     evidence's 201 envelope, PYQ's batch result) — expressed by the caller
//     through isSuccess / post-processing, not by this module,
//   • endpoints, size limits, file-type allow-lists, quota/rate-limit models,
//     storage targets — all flow-side.
//
// Observable contracts preserved byte-for-byte:
//   • error envelope: every failure surfaces `body.error` verbatim, falling
//     back to the historical per-transport message ('Upload failed (status)'
//     for the XHR path, 'upload failed (status)' for the evidence fetch path),
//   • XHR progress: integer 0-100, only when lengthComputable,
//   • XHR network-failure message 'Network error during upload' and
//     abort message 'Upload cancelled',
//   • JSON-parse failure on the XHR path rejects 'Upload failed (status)'.

/** Scalar fields the flow appends before the file part (order-insensitive on
 * the server: every route reads parts by name). `undefined` values are skipped. */
export function buildUploadForm(
  fields: Record<string, string | undefined>,
  file: File,
  fileField = 'file',
): FormData {
  const form = new FormData()
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined) form.set(key, value)
  }
  form.set(fileField, file)
  return form
}

/** Integer 0-100 upload percent; null when the event is not lengthComputable
 * (matches the historical materials guard that never emitted a bogus percent). */
export function uploadProgressPercent(e: { lengthComputable: boolean; loaded: number; total: number }): number | null {
  if (!e.lengthComputable) return null
  return Math.round((e.loaded / e.total) * 100)
}

/** Normalises an error body into the user-facing message. Non-object bodies
 * and bodies without a string `error` fall back to `fallback ?? Upload failed
 * (status)`. */
export function uploadErrorMessage(body: unknown, status: number, fallback?: string): string {
  if (body && typeof body === 'object') {
    const err = (body as { error?: unknown }).error
    if (typeof err === 'string') return err
  }
  return fallback ?? `Upload failed (${status})`
}

/** Tolerant JSON parse of a fetch Response — never throws, mirrors the
 * historical `res.json().catch(() => ({}))` pattern. */
export async function parseResponseJson(res: Response): Promise<unknown> {
  try {
    return await res.json()
  } catch {
    return {}
  }
}

/** Minimal structural surface of XMLHttpRequest used by the transport —
 * injectable so the transport is unit-testable outside a DOM. */
export interface UploadXhrLike {
  open(method: string, url: string): void
  send(body: FormData): void
  upload: { onprogress: ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null }
  onload: (() => void) | null
  onerror: (() => void) | null
  onabort: (() => void) | null
  status: number
  responseText: string
}

export interface XhrUploadOptions<T> {
  url: string
  form: FormData
  onProgress?: (pct: number) => void
  /** Flow-specific success predicate on a 2xx response. When provided, a 2xx
   * resolves only if the predicate holds; otherwise the promise rejects with
   * `body.error ?? Upload failed (status)` — exactly the historical
   * materials-flow semantics (`body.documentId` required). */
  isSuccess?: (body: T) => boolean
  /** Test seam only. Production always uses the real XMLHttpRequest. */
  xhrFactory?: () => UploadXhrLike
}

/** XHR upload transport adapter — the materials-flow mechanics, generalised.
 * Reports integer progress while the body is in flight, parses the JSON
 * response, and reproduces the historical failure messages verbatim. */
export function xhrUpload<T = unknown>(options: XhrUploadOptions<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const xhr: UploadXhrLike = options.xhrFactory
      ? options.xhrFactory()
      : (new XMLHttpRequest() as unknown as UploadXhrLike)
    xhr.open('POST', options.url)
    xhr.upload.onprogress = e => {
      const pct = uploadProgressPercent(e)
      if (pct !== null && options.onProgress) options.onProgress(pct)
    }
    xhr.onload = () => {
      try {
        const body = JSON.parse(xhr.responseText) as T
        if (xhr.status >= 200 && xhr.status < 300 && (options.isSuccess ? options.isSuccess(body) : true)) {
          resolve(body)
        } else {
          reject(new Error(uploadErrorMessage(body, xhr.status)))
        }
      } catch {
        reject(new Error(`Upload failed (${xhr.status})`))
      }
    }
    xhr.onerror = () => reject(new Error('Network error during upload'))
    xhr.onabort = () => reject(new Error('Upload cancelled'))
    xhr.send(options.form)
  })
}

/** fetch-based FormData upload adapter — the expert-evidence-flow mechanics:
 * browser-set multipart boundary (no explicit content-type header), tolerant
 * JSON parse, error-envelope throw with the historical lowercase fallback. */
export async function fetchFormUpload<T>(url: string, form: FormData): Promise<T> {
  const res = await fetch(url, { method: 'POST', body: form })
  const body = await parseResponseJson(res)
  if (!res.ok) throw new Error(uploadErrorMessage(body, res.status, `upload failed (${res.status})`))
  return body as T
}

/** Honest byte-size formatting shared by the upload UIs (B / KB / MB). */
export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0 B'
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`
  return `${(n / (1024 * 1024)).toFixed(1)} MB`
}
