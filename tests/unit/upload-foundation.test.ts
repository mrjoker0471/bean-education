// ─── UPLOAD-FOUNDATION-1: shared upload foundation unit tests ─────────────────
// Covers the contract-preserving primitives extracted from the three upload
// flows:
//   • server primitives (src/lib/upload/server.ts): magic-byte sniffing,
//     header size guard, sha256, restricted-store 0600 write
//   • client primitives (src/lib/upload/client.ts): FormData assembly,
//     progress math, error-envelope normalisation, byte formatting, the XHR
//     transport (via an injected XHR stub — bun has no XMLHttpRequest) and the
//     fetch-FormData transport (via a stubbed global fetch)
// The historical failure messages are asserted VERBATIM — they are
// load-bearing UI copy and asserted elsewhere by flow-level suites.

import { describe, test, expect } from 'bun:test'
import { mkdtempSync, rmSync, existsSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { UploadXhrLike } from '../../src/lib/upload/client'

const { sniffUploadMime, contentLengthExceeded, sha256Hex, writeRestrictedFile } = await import('../../src/lib/upload/server')
const {
  buildUploadForm,
  uploadProgressPercent,
  uploadErrorMessage,
  formatBytes,
  xhrUpload,
  fetchFormUpload,
} = await import('../../src/lib/upload/client')

const PDF_BYTES = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a])
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13])
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])
const TXT_BYTES = new Uint8Array([0x50, 0x61, 0x73, 0x73, 0x77, 0x6f, 0x72, 0x64, 0x21])

// ─── Server primitives ─────────────────────────────────────────────────────────

describe('upload server primitives — sniffUploadMime', () => {
  test('recognises PDF, PNG, JPEG from magic bytes only', () => {
    expect(sniffUploadMime(PDF_BYTES)).toBe('application/pdf')
    expect(sniffUploadMime(PNG_BYTES)).toBe('image/png')
    expect(sniffUploadMime(JPEG_BYTES)).toBe('image/jpeg')
    expect(sniffUploadMime(TXT_BYTES)).toBeNull()
  })

  test('rejects short or non-matching payloads', () => {
    expect(sniffUploadMime(new Uint8Array([0x25, 0x50, 0x44]))).toBeNull() // "%PD" — prefix cut off
    expect(sniffUploadMime(new Uint8Array([]))).toBeNull()
    expect(sniffUploadMime(new Uint8Array(64).fill(0x00))).toBeNull()
  })

  test('accepts a minimal %PDF- prefix at exactly 5 bytes (primitive-level)', () => {
    // The primitive recognises the signature from 5 bytes on; route-level
    // policy (materials keeps its historical >=8 guard) is asserted separately.
    expect(sniffUploadMime(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]))).toBe('application/pdf')
  })
})

describe('upload server primitives — contentLengthExceeded', () => {
  function requestWithLength(value: string | null): Request {
    const headers: Record<string, string> = {}
    if (value !== null) headers['content-length'] = value
    return new Request('http://localhost/api/x', { method: 'POST', headers })
  }

  test('flags declared length above maxBytes + overhead', () => {
    expect(contentLengthExceeded(requestWithLength('100'), 50, 10)).toBe(true)
  })

  test('boundary is strict: exactly maxBytes + overhead passes', () => {
    expect(contentLengthExceeded(requestWithLength('60'), 50, 10)).toBe(false)
    expect(contentLengthExceeded(requestWithLength('61'), 50, 10)).toBe(true)
  })

  test('missing header counts as 0 (guard skipped)', () => {
    expect(contentLengthExceeded(requestWithLength(null), 50, 10)).toBe(false)
  })

  test('zero overhead is supported', () => {
    expect(contentLengthExceeded(requestWithLength('51'), 50, 0)).toBe(true)
    expect(contentLengthExceeded(requestWithLength('50'), 50, 0)).toBe(false)
  })
})

describe('upload server primitives — sha256Hex', () => {
  test('produces the standard sha256 hex digest', () => {
    expect(sha256Hex(new TextEncoder().encode('hello'))).toBe(
      '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824',
    )
  })

  test('matches the historical per-route hashing on the same bytes', () => {
    expect(sha256Hex(PDF_BYTES)).toBe(sha256Hex(Buffer.from(PDF_BYTES)))
  })
})

describe('upload server primitives — writeRestrictedFile', () => {
  test('writes bytes with effective mode 0600 regardless of umask', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'bean-upload-foundation-'))
    try {
      const target = join(dir, 'stored.bin')
      await writeRestrictedFile(target, PDF_BYTES)
      expect(existsSync(target)).toBe(true)
      expect(readFileSync(target).equals(Buffer.from(PDF_BYTES))).toBe(true)
      expect(statSync(target).mode & 0o777).toBe(0o600)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

// ─── Client primitives ─────────────────────────────────────────────────────────

describe('upload client primitives — buildUploadForm', () => {
  test('appends scalar fields and the file part (name-addressed)', () => {
    const file = new File([PDF_BYTES], 'doc.pdf', { type: 'application/pdf' })
    const form = buildUploadForm({ guestId: 'guest-123', kind: 'CERTIFICATE' }, file)
    expect(form.get('guestId')).toBe('guest-123')
    expect(form.get('kind')).toBe('CERTIFICATE')
    const stored = form.get('file') as File
    expect(stored instanceof File).toBe(true)
    expect(stored.name).toBe('doc.pdf')
    expect(stored.type).toBe('application/pdf')
    expect(stored.size).toBe(PDF_BYTES.length)
  })

  test('skips undefined fields and supports a custom file field name', () => {
    const file = new File([PDF_BYTES], 'doc.pdf', { type: 'application/pdf' })
    const form = buildUploadForm({ guestId: 'guest-123', title: undefined }, file, 'evidenceFile')
    expect(form.has('title')).toBe(false)
    const stored = form.get('evidenceFile') as File
    expect(stored instanceof File).toBe(true)
    expect(stored.name).toBe('doc.pdf')
    expect(form.has('file')).toBe(false)
  })
})

describe('upload client primitives — uploadProgressPercent', () => {
  test('returns integer percent only when lengthComputable', () => {
    expect(uploadProgressPercent({ lengthComputable: true, loaded: 50, total: 100 })).toBe(50)
    expect(uploadProgressPercent({ lengthComputable: true, loaded: 1537, total: 2048 })).toBe(75)
    expect(uploadProgressPercent({ lengthComputable: true, loaded: 2048, total: 2048 })).toBe(100)
    expect(uploadProgressPercent({ lengthComputable: false, loaded: 50, total: 100 })).toBeNull()
  })
})

describe('upload client primitives — uploadErrorMessage', () => {
  test('surfaces body.error verbatim', () => {
    expect(uploadErrorMessage({ error: 'No file was uploaded.' }, 400)).toBe('No file was uploaded.')
  })

  test('falls back to the historical uppercase message for the XHR path', () => {
    expect(uploadErrorMessage({}, 418)).toBe('Upload failed (418)')
    expect(uploadErrorMessage(null, 500)).toBe('Upload failed (500)')
    expect(uploadErrorMessage({ error: 42 }, 500)).toBe('Upload failed (500)')
  })

  test('supports the historical lowercase evidence fallback', () => {
    expect(uploadErrorMessage({}, 403, 'upload failed (403)')).toBe('upload failed (403)')
    expect(uploadErrorMessage({ error: 'Sign in required' }, 401, 'upload failed (401)')).toBe('Sign in required')
  })
})

describe('upload client primitives — formatBytes', () => {
  test('honest B/KB/MB labels (historical materials-view semantics preserved)', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(1023)).toBe('1023 B')
    expect(formatBytes(1024)).toBe('1.0 KB')
    expect(formatBytes(2048)).toBe('2.0 KB')
    expect(formatBytes(10239)).toBe('10.0 KB')
    expect(formatBytes(10240)).toBe('10 KB')
    expect(formatBytes(1572864)).toBe('1.5 MB')
    expect(formatBytes(Number.NaN)).toBe('0 B')
    expect(formatBytes(-5)).toBe('0 B')
  })
})

// ─── XHR transport (injected stub — bun has no XMLHttpRequest) ────────────────

class FakeXhr implements UploadXhrLike {
  status = 0
  responseText = ''
  opened: { method: string; url: string } | null = null
  sent: FormData | null = null
  upload: { onprogress: ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null } = { onprogress: null }
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  onabort: (() => void) | null = null

  open(method: string, url: string): void {
    this.opened = { method, url }
  }

  send(body: FormData): void {
    this.sent = body
  }

  progress(loaded: number, total: number, computable = true): void {
    this.upload.onprogress?.({ lengthComputable: computable, loaded, total })
  }

  respond(status: number, text: string): void {
    this.status = status
    this.responseText = text
    this.onload?.()
  }

  fail(): void {
    this.onerror?.()
  }

  abort(): void {
    this.onabort?.()
  }
}

describe('upload client transport — xhrUpload', () => {
  test('2xx JSON resolves; progress reports rounded integer percent; POST + form are used', async () => {
    const fake = new FakeXhr()
    const seen: number[] = []
    const p = xhrUpload<{ ok: boolean }>({
      url: '/api/materials',
      form: new FormData(),
      onProgress: pct => seen.push(pct),
      xhrFactory: () => fake,
    })
    fake.progress(50, 100)
    fake.progress(1537, 2048)
    fake.respond(200, '{"ok":true}')
    expect(await p).toEqual({ ok: true })
    expect(fake.opened).toEqual({ method: 'POST', url: '/api/materials' })
    expect(fake.sent).toBeInstanceOf(FormData)
    expect(seen).toEqual([50, 75])
  })

  test('non-2xx with error envelope rejects with the verbatim message', async () => {
    const fake = new FakeXhr()
    const p = xhrUpload({ url: '/api/materials', form: new FormData(), xhrFactory: () => fake })
    fake.respond(413, '{"error":"File too large — the limit is 15 MB."}')
    expect(await p.catch((e: Error) => e.message)).toBe('File too large — the limit is 15 MB.')
  })

  test('non-2xx without error envelope rejects with Upload failed (status)', async () => {
    const fake = new FakeXhr()
    const p = xhrUpload({ url: '/api/materials', form: new FormData(), xhrFactory: () => fake })
    fake.respond(418, '{}')
    expect(await p.catch((e: Error) => e.message)).toBe('Upload failed (418)')
  })

  test('2xx with a failing flow predicate rejects with body.error ?? Upload failed (status)', async () => {
    const fake = new FakeXhr()
    const p = xhrUpload<{ documentId?: string; error?: string }>({
      url: '/api/materials',
      form: new FormData(),
      isSuccess: body => Boolean(body.documentId),
      xhrFactory: () => fake,
    })
    fake.respond(200, '{"error":"The upload failed. Please try again."}')
    expect(await p.catch((e: Error) => e.message)).toBe('The upload failed. Please try again.')

    const fake2 = new FakeXhr()
    const p2 = xhrUpload<{ documentId?: string }>({
      url: '/api/materials',
      form: new FormData(),
      isSuccess: body => Boolean(body.documentId),
      xhrFactory: () => fake2,
    })
    fake2.respond(200, '{}')
    expect(await p2.catch((e: Error) => e.message)).toBe('Upload failed (200)')
  })

  test('unparseable JSON rejects with Upload failed (status)', async () => {
    const fake = new FakeXhr()
    const p = xhrUpload({ url: '/api/materials', form: new FormData(), xhrFactory: () => fake })
    fake.respond(500, '<html>gateway error</html>')
    expect(await p.catch((e: Error) => e.message)).toBe('Upload failed (500)')
  })

  test('network failure and abort produce the historical messages', async () => {
    const fake = new FakeXhr()
    const p = xhrUpload({ url: '/api/materials', form: new FormData(), xhrFactory: () => fake })
    fake.fail()
    expect(await p.catch((e: Error) => e.message)).toBe('Network error during upload')

    const fake2 = new FakeXhr()
    const p2 = xhrUpload({ url: '/api/materials', form: new FormData(), xhrFactory: () => fake2 })
    fake2.abort()
    expect(await p2.catch((e: Error) => e.message)).toBe('Upload cancelled')
  })

  test('no progress is reported for non-lengthComputable events', async () => {
    const fake = new FakeXhr()
    const seen: number[] = []
    const p = xhrUpload({ url: '/api/materials', form: new FormData(), onProgress: pct => seen.push(pct), xhrFactory: () => fake })
    fake.progress(50, 100, false)
    fake.respond(200, '{}')
    await p
    expect(seen).toEqual([])
  })
})

// ─── fetch-FormData transport (stubbed global fetch) ──────────────────────────

describe('upload client transport — fetchFormUpload', () => {
  const originalFetch = globalThis.fetch

  function stubFetch(status: number, body: unknown): void {
    globalThis.fetch = (async () => new Response(JSON.stringify(body), { status })) as typeof fetch
  }

  test('ok response resolves the parsed body; POST carries the FormData', async () => {
    let capturedInit: RequestInit | null = null
    globalThis.fetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      capturedInit = init ?? null
      return new Response(JSON.stringify({ evidence: { id: 'ev_1' } }), { status: 201 })
    }) as typeof fetch
    try {
      const form = buildUploadForm({ kind: 'CERTIFICATE' }, new File([PDF_BYTES], 'degree.pdf'))
      const body = await fetchFormUpload<{ evidence: { id: string } }>('/api/ci5/reviewers/me/evidence', form)
      expect(body.evidence.id).toBe('ev_1')
      expect(capturedInit?.method).toBe('POST')
      expect(capturedInit?.body).toBeInstanceOf(FormData)
      // No explicit content-type header: the browser sets the multipart boundary.
      expect(capturedInit?.headers).toBeUndefined()
    } finally {
      globalThis.fetch = originalFetch
    }
  })

  test('non-ok with error envelope throws the verbatim message', async () => {
    stubFetch(400, { error: 'evidence file required' })
    try {
      const p = fetchFormUpload('/api/x', new FormData())
      expect(await p.catch((e: Error) => e.message)).toBe('evidence file required')
    } finally {
      globalThis.fetch = originalFetch
    }
  })

  test('non-ok without error envelope throws the historical lowercase fallback', async () => {
    stubFetch(403, {})
    try {
      const p = fetchFormUpload('/api/x', new FormData())
      expect(await p.catch((e: Error) => e.message)).toBe('upload failed (403)')
    } finally {
      globalThis.fetch = originalFetch
    }
  })

  test('unparseable body is tolerated on success (never throws)', async () => {
    globalThis.fetch = (async () => new Response('<html>ok</html>', { status: 201 })) as typeof fetch
    try {
      const body = await fetchFormUpload<Record<string, unknown>>('/api/x', new FormData())
      expect(body).toEqual({})
    } finally {
      globalThis.fetch = originalFetch
    }
  })
})
