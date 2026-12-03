// ─── UPLOAD-FOUNDATION-1: materials upload route contract tests ───────────────
// Fills the coverage gap recorded in the compatibility-gate inspection: no
// direct route-level test existed for POST /api/materials. These tests pin the
// EXACT observable contract that the UPLOAD-FOUNDATION-1 consolidation must
// preserve (and that CP-2's migration already keeps):
//   • 200 {documentId} for a valid PDF; row QUEUED; file in db/uploads 0600;
//     DOCUMENT_ANALYSIS job enqueued; sha256 contentHash
//   • 200 {documentId, duplicate:true} idempotency for the same guest+bytes
//   • 400 'No file was uploaded.' / 'Invalid upload metadata.' / 'The file is
//     empty.'
//   • 413 'File too large — the limit is 15 MB.' (file.size AND header guard)
//   • 415 'This is not a valid PDF file. …' (magic bytes; short %PDF- prefix
//     still refused via the historical >=8-byte minimum)
//   • 429 'Hourly analysis limit reached (30/hour) — please try again later.'
// Isolated real-DB harness (same pattern as ci6-expert-applications.test.ts).

import { describe, test, expect, afterAll } from 'bun:test'
import { mkdtempSync, rmSync, existsSync, readFileSync, statSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import type { NextRequest } from 'next/server'

process.env.DATABASE_URL = ''

const tmp = mkdtempSync(join(tmpdir(), 'bean-materials-'))
const isolatedUrl = `file:${join(tmp, 'materials.db')}`
process.env.DATABASE_URL = isolatedUrl

execFileSync('node_modules/.bin/prisma', ['migrate', 'deploy'], {
  env: { ...process.env, DATABASE_URL: isolatedUrl },
  timeout: 180_000,
  stdio: 'ignore',
})

const { PrismaClient } = await import('@prisma/client')
const client = new PrismaClient({ datasources: { db: { url: isolatedUrl } } })

const { completeAuthMock } = await import('../helpers/auth-mock')
const { mock } = await import('bun:test')
mock.module('@/lib/db', () => ({ db: client }))
mock.module('@/lib/auth', () => ({ ...completeAuthMock() }))

const { POST } = await import('@/app/api/materials/route')
const { MAX_UPLOAD_BYTES, MAX_UPLOAD_MB } = await import('@/lib/riishe/types')

const PDF_BYTES = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xbe, 0xc0])
// Distinct payloads (one extra byte each) so quota/metadata tests never hit
// the duplicate-idempotency short-circuit, which correctly fires BEFORE the
// quota reservation and would mask the 429 contract under test.
const LABELED_PDF_BYTES = new Uint8Array([...PDF_BYTES, 0x01])
const QUOTA_PDF_BYTES = new Uint8Array([...PDF_BYTES, 0x02])
const SHORT_PDF_PREFIX = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]) // "%PDF-1" — 6 bytes
const TXT_BYTES = new Uint8Array([0x50, 0x61, 0x73, 0x73, 0x77, 0x6f, 0x72, 0x64, 0x21])

const GUEST = 'guest-upload-contract-01'
const createdFilePaths: string[] = []

interface UploadParts {
  guestId?: string
  fileBytes?: Uint8Array
  fileName?: string
  fileType?: string
  fields?: Record<string, string>
}

function uploadRequest(parts: UploadParts, headers?: Record<string, string>): NextRequest {
  const form = new FormData()
  if (parts.guestId !== undefined) form.set('guestId', parts.guestId)
  for (const [k, v] of Object.entries(parts.fields ?? {})) form.set(k, v)
  if (parts.fileBytes !== undefined) {
    form.set('file', new File([parts.fileBytes], parts.fileName ?? 'doc.pdf', { type: parts.fileType ?? 'application/pdf' }))
  }
  return new Request('http://localhost/api/materials', { method: 'POST', headers, body: form }) as unknown as NextRequest
}

async function bodyOf(res: Response): Promise<Record<string, unknown>> {
  const text = await res.text()
  try { return JSON.parse(text) as Record<string, unknown> } catch { return {} }
}

/** Current UTC hour bucket — same computation as jobs.ts hourWindow(). */
function currentWindowKey(): string {
  const start = new Date()
  start.setUTCMinutes(0, 0, 0)
  return start.toISOString().slice(0, 13)
}

/** The route fires `void enqueueJob(...)` — the job row lands asynchronously
 * after the response. Poll briefly instead of racing the insert. */
async function waitForJob(refId: string, attempts = 40): Promise<{ ownerId: string | null; status: string | null } | null> {
  for (let i = 0; i < attempts; i++) {
    const job = await client.riisheJob.findUnique({
      where: { kind_refId: { kind: 'DOCUMENT_ANALYSIS', refId } },
      select: { ownerId: true, status: true },
    })
    if (job) return job
    await new Promise(resolve => setTimeout(resolve, 50))
  }
  return null
}

afterAll(async () => {
  for (const p of createdFilePaths) {
    try { unlinkSync(p) } catch { /* already gone */ }
  }
  await client.$disconnect()
  rmSync(tmp, { recursive: true, force: true })
})

describe('POST /api/materials — contract (UPLOAD-FOUNDATION-1)', () => {
  test('200 {documentId}: stores the file 0600 in db/uploads, row QUEUED, job enqueued, sha256 hash', async () => {
    const res = await POST(uploadRequest({ guestId: GUEST, fileBytes: PDF_BYTES, fileName: 'lecture-notes.pdf' }))
    expect(res.status).toBe(200)
    const body = await bodyOf(res)
    expect(typeof body.documentId).toBe('string')
    expect(body.duplicate).toBeUndefined()
    expect(body.error).toBeUndefined()

    const row = await client.studyDocument.findUnique({ where: { id: body.documentId as string } })
    expect(row?.status).toBe('QUEUED')
    expect(row?.mimeType).toBe('application/pdf')
    expect(row?.originalName).toBe('lecture-notes.pdf')
    expect(row?.contentHash).toBe(createHash('sha256').update(PDF_BYTES).digest('hex'))
    expect(row?.fileSize).toBe(PDF_BYTES.length)
    expect(row?.storedPath.startsWith(join(process.cwd(), 'db', 'uploads'))).toBe(true)
    expect(existsSync(row!.storedPath)).toBe(true)
    expect(readFileSync(row!.storedPath).equals(Buffer.from(PDF_BYTES))).toBe(true)
    expect(statSync(row!.storedPath).mode & 0o777).toBe(0o600)
    createdFilePaths.push(row!.storedPath)

    const job = await waitForJob(body.documentId as string)
    expect(job?.ownerId).toBe(GUEST)
    expect(job?.status).toBe('QUEUED')
  })

  test('200 {documentId, duplicate:true}: identical bytes for the same guest are idempotent', async () => {
    const res = await POST(uploadRequest({ guestId: GUEST, fileBytes: PDF_BYTES, fileName: 'lecture-notes.pdf' }))
    expect(res.status).toBe(200)
    const body = await bodyOf(res)
    expect(body.duplicate).toBe(true)
    const rows = await client.studyDocument.findMany({ where: { guestId: GUEST, originalName: 'lecture-notes.pdf' } })
    expect(rows.length).toBe(1)
  })

  test('400 "No file was uploaded." when the file part is missing', async () => {
    const res = await POST(uploadRequest({ guestId: GUEST }))
    expect(res.status).toBe(400)
    expect((await bodyOf(res)).error).toBe('No file was uploaded.')
  })

  test('400 "Invalid upload metadata." when guestId violates its bounds', async () => {
    const res = await POST(uploadRequest({ guestId: 'short', fileBytes: PDF_BYTES }))
    expect(res.status).toBe(400)
    expect((await bodyOf(res)).error).toBe('Invalid upload metadata.')
  })

  test('400 "The file is empty." for a zero-byte file', async () => {
    const res = await POST(uploadRequest({ guestId: GUEST, fileBytes: new Uint8Array(0) }))
    expect(res.status).toBe(400)
    expect((await bodyOf(res)).error).toBe('The file is empty.')
  })

  test('415 verbatim message for non-PDF content (magic bytes, not extension)', async () => {
    const res = await POST(uploadRequest({ guestId: GUEST, fileBytes: TXT_BYTES, fileName: 'notes.pdf' }))
    expect(res.status).toBe(415)
    expect((await bodyOf(res)).error).toBe('This is not a valid PDF file. Riishe currently supports PDF uploads.')
  })

  test('415 keeps the historical >=8-byte minimum: a short %PDF- prefix is refused', async () => {
    const res = await POST(uploadRequest({ guestId: GUEST, fileBytes: SHORT_PDF_PREFIX }))
    expect(res.status).toBe(415)
    expect((await bodyOf(res)).error).toBe('This is not a valid PDF file. Riishe currently supports PDF uploads.')
  })

  test(`413 "File too large — the limit is ${MAX_UPLOAD_MB} MB." when file.size exceeds the cap`, async () => {
    const oversize = new Uint8Array(MAX_UPLOAD_BYTES + 1) // zeroes; size check fires before the magic check
    const res = await POST(uploadRequest({ guestId: GUEST, fileBytes: oversize }))
    expect(res.status).toBe(413)
    expect((await bodyOf(res)).error).toBe(`File too large — the limit is ${MAX_UPLOAD_MB} MB.`)
  })

  test('413 via the early header guard before the body is buffered', async () => {
    const declared = MAX_UPLOAD_BYTES + 1024 * 512 + 1
    const res = await POST(
      uploadRequest({ guestId: GUEST, fileBytes: PDF_BYTES }, { 'content-length': String(declared) }),
    )
    expect(res.status).toBe(413)
    expect((await bodyOf(res)).error).toBe(`File too large — the limit is ${MAX_UPLOAD_MB} MB.`)
  })

  test('429 verbatim quota message when the hourly analyse quota is exhausted', async () => {
    await client.jobQuota.upsert({
      where: { ownerKey_kind_windowKey: { ownerKey: GUEST, kind: 'analyse', windowKey: currentWindowKey() } },
      create: { ownerKey: GUEST, kind: 'analyse', windowKey: currentWindowKey(), windowStart: new Date(), count: 30 },
      update: { count: 30 },
    })
    const res = await POST(uploadRequest({ guestId: GUEST, fileBytes: QUOTA_PDF_BYTES, fileName: 'another.pdf' }))
    expect(res.status).toBe(429)
    expect((await bodyOf(res)).error).toBe('Hourly analysis limit reached (30/hour) — please try again later.')
    // No orphan file behind the refusal
    const orphan = await client.studyDocument.findMany({ where: { guestId: GUEST, originalName: 'another.pdf' } })
    expect(orphan.length).toBe(0)
    await client.jobQuota.deleteMany({ where: { ownerKey: GUEST, kind: 'analyse' } })
  })

  test('optional metadata fields are persisted (title + labels)', async () => {
    const res = await POST(uploadRequest({
      guestId: GUEST,
      fileBytes: LABELED_PDF_BYTES,
      fileName: 'labelled.pdf',
      fields: { title: 'My Study Pack', examLabel: 'JEE Main', subjectLabel: 'Physics', topicLabel: 'Kinematics' },
    }))
    expect(res.status).toBe(200)
    const body = await bodyOf(res)
    const row = await client.studyDocument.findUnique({ where: { id: body.documentId as string } })
    expect(row?.title).toBe('My Study Pack')
    expect(row?.examLabel).toBe('JEE Main')
    expect(row?.subjectLabel).toBe('Physics')
    expect(row?.topicLabel).toBe('Kinematics')
    createdFilePaths.push(row!.storedPath)
    // Wait for the detached enqueue to land so afterAll never disconnects
    // Prisma mid-insert (would surface as an unhandled engine error).
    await waitForJob(body.documentId as string)
  })
})
