// ─── Shared low-level upload server foundation (UPLOAD-FOUNDATION-1) ──────────
//
// Pure, policy-free primitives extracted from the two server-side file-accepting
// flows (materials POST /api/materials, expert evidence POST
// /api/ci5/reviewers/me/evidence). Route-level policy is deliberately NOT here:
//   • auth/role/session wiring (materials has none — guestId-as-identity;
//     evidence uses requireStudent + rate limiting; PYQ uses sameOrigin +
//     curator role) — stays in the routes,
//   • response envelopes and status codes (200 {documentId, duplicate?} vs 201
//     {evidence:{…}}) — routes keep writing their own bodies,
//   • quota vs rate-limit reservation models — flow-side,
//   • storage NAMING conventions (db/uploads/{uuid}.pdf vs db/evidence/ev_*.ext)
//     and directory layout (ops2 backup/restore depends on them) — flow-side.
//
// Import-hygiene constraint (bun mock.module semantics): this module must stay
// pure — no db, no auth, no env-dependent singletons — so route test suites can
// mock @/lib/db and @/lib/auth without touching these primitives.

import { createHash } from 'node:crypto'
import { chmod, writeFile } from 'node:fs/promises'

/** Content types this application accepts for uploads, sniffed from magic
 * bytes — client-supplied MIME strings are never trusted. */
export type UploadMimeType = 'application/pdf' | 'image/png' | 'image/jpeg'

/** Magic-byte content sniffing shared by both file-accepting routes.
 * Returns null for anything that does not start with a recognised signature:
 * %PDF- (PDF), \x89PNG\r\n\x1a\n (PNG), \xFF\xD8\xFF (JPEG). */
export function sniffUploadMime(bytes: Uint8Array): UploadMimeType | null {
  if (bytes.length >= 5 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d) {
    return 'application/pdf' // %PDF-
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) {
    return 'image/png'
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg'
  }
  return null
}

/** Early header-based size guard, evaluated BEFORE the body is buffered.
 * `overheadBytes` keeps the historical multipart-envelope allowances
 * (materials: 512 KiB, evidence: 64 KiB). Returns true when the declared
 * content-length exceeds maxBytes + overheadBytes. */
export function contentLengthExceeded(req: Request, maxBytes: number, overheadBytes: number): boolean {
  const declared = Number(req.headers.get('content-length') ?? '0')
  return declared > maxBytes + overheadBytes
}

/** sha256 hex digest of the received bytes (the idempotency + audit identity
 * both flows persist). */
export function sha256Hex(bytes: Uint8Array | Buffer): string {
  return createHash('sha256').update(bytes).digest('hex')
}

/** Restricted-store write: owner-only file bytes. Created with mode 0600 and
 * chmod-ed 0600 so the effective permissions never depend on the process
 * umask. Both historical call sites intended exactly this ("never
 * web-served directly; owner rw only"). */
export async function writeRestrictedFile(absPath: string, bytes: Uint8Array | Buffer): Promise<void> {
  await writeFile(absPath, bytes, { mode: 0o600 })
  await chmod(absPath, 0o600)
}
