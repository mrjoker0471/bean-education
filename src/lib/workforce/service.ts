// ─── Coordinated AI Education Workforce (CAEW-1) — request lifecycle service ──
// Owns everything that touches the database for a study review:
//   • replay protection (a completed review with the same replay key inside
//     the window is returned verbatim, `reused: true`, ZERO model calls —
//     the durable dedupe equivalent without a queue),
//   • replay-key collision collapse at the DB level (the @@unique constraint
//     + P2002 re-read, the twin convergence precedent),
//   • single-row persistence AFTER the payload passed the strict schema,
//   • append-only audit rows (best-effort on reads, honest classes on failures;
//     detail never carries learner content),
//   • the owner-scoped history list.
// The service imports the coordinator; the coordinator never imports this
// file — no cycles, no way for a specialist to reach a write path.

import { Prisma } from '@prisma/client'
import { createHash, randomUUID } from 'node:crypto'
import { db } from '@/lib/db'
import {
  REVIEWS_PAGE_SIZE,
  WORKFORCE_AUDIT_ACTION,
  WORKFORCE_AUDIT_ENTITY,
  WORKFORCE_REPLAY_WINDOW_MINUTES,
} from './constants'
import { digestOf } from './digest'
import {
  studyReviewPayloadSchema,
  type StudyReviewListDTO,
  type StudyReviewPayloadDTO,
  type StudyReviewResponseDTO,
  type WorkforceDomain,
} from './contracts'
import { buildReplayKey, slotKeyFor } from './digest'
import { executeStudyReview, ScopeNotFoundError } from './coordinator'

export interface RunReviewInput {
  guestId: string
  studentId: string | null
  actorRole: string
  domain: WorkforceDomain
  examSlug?: string | null
  courseSlug?: string | null
  tz: string
}

export type RunReviewResult =
  | { ok: true; response: StudyReviewResponseDTO }
  | { ok: false; status: number; error: string }

/** The audit actor column: the signed-in student id, else the guest bearer id. */
function actorOf(input: { guestId: string; studentId: string | null }): string {
  return input.studentId ?? input.guestId
}

/** Best-effort audit write — NEVER blocks the read or the run (platform convention). */
async function audit(action: string, entityType: string, entityId: string, actorId: string, actorRole: string, detail: string | null): Promise<void> {
  try {
    await db.workforceAuditEvent.create({
      data: { entityType, entityId, actorId, actorRole, action, detail },
    })
  } catch {
    // Audit failure never blocks the user-facing outcome.
  }
}

/** Coarse counts only — audit detail never carries learner content or recommendation text. */
function coarseDetail(payload: StudyReviewPayloadDTO): string {
  const parts = [
    `status ${payload.status}`,
    `topicsInBrief ${payload.evidenceSummary.topicsInBrief}`,
    `topicsOmitted ${payload.evidenceSummary.topicsOmitted}`,
    `recommendations ${payload.recommendations.length}`,
    `droppedUnresolved ${payload.uncertainty.droppedUnresolved}`,
  ]
  if (payload.uncertainty.failureReason) parts.push(`failureReason ${payload.uncertainty.failureReason}`)
  return parts.join('; ')
}

/**
 * Run one study review for the requesting owner.
 *
 * Failure semantics are honest end-to-end: a failed run PERSISTS its failure
 * payload under a NONCE replay key (so the owner sees the honest state in
 * history) but never occupies the dedupe key — a FAILED row does not satisfy
 * a replay lookup (status filter below) and cannot block a genuine re-run.
 * COMPLETED and ABSTAINED rows own the pure replayKey: within the window they
 * are returned verbatim with zero model calls.
 */
export async function runStudyReview(input: RunReviewInput, now = new Date()): Promise<RunReviewResult> {
  const paramsCanonical = JSON.stringify({ domain: input.domain, examSlug: input.examSlug ?? null, courseSlug: input.courseSlug ?? null, tz: input.tz })

  // SLOT-ALIGNED replay: the key encodes the 30-minute window slot computed
  // from the passed `now`, so every run inside the slot replays verbatim and
  // the next slot is a genuine re-run (the unique constraint never blocks
  // recovery). The slot membership IS the freshness bound — no clock mixing.
  const slotKey = slotKeyFor(now)
  const replayKey = buildReplayKey(actorOf(input), input.domain, input.courseSlug ?? input.examSlug ?? '', paramsCanonical, slotKey)

  // ── Replay window: return the completed/abstained review verbatim ─────────
  const existing = await db.workforceStudyReview.findFirst({
    where: { replayKey, status: { in: ['COMPLETED', 'INSUFFICIENT_EVIDENCE'] } },
    orderBy: { createdAt: 'desc' },
  })
  if (existing) {
    const parsed = studyReviewPayloadSchema.safeParse(JSON.parse(existing.payloadJson))
    if (parsed.success) {
      void audit(
        WORKFORCE_AUDIT_ACTION.REVIEW_ACCESSED,
        WORKFORCE_AUDIT_ENTITY.REVIEW,
        existing.id,
        actorOf(input),
        input.actorRole,
        'replayed within window; zero model calls',
      )
      return { ok: true, response: { reviewId: existing.id, payload: parsed.data, reused: true } }
    }
    // Corrupt stored payload (should be impossible): fall through to a fresh run.
  }

  // ── Execute the fixed plan ─────────────────────────────────────────────────
  let outcome
  try {
    outcome = await executeStudyReview(
      { guestId: input.guestId, domain: input.domain, examSlug: input.examSlug, courseSlug: input.courseSlug, tz: input.tz, actorRole: input.actorRole },
      now,
    )
  } catch (err) {
    if (err instanceof ScopeNotFoundError) {
      return { ok: false, status: 404, error: 'This scope does not exist in the curriculum.' }
    }
    // Unexpected coordinator failure: honest 500, audit, nothing persisted.
    console.error('[workforce/runStudyReview]', err)
    void audit(
      WORKFORCE_AUDIT_ACTION.REVIEW_FAILED,
      WORKFORCE_AUDIT_ENTITY.ACCESS,
      actorOf(input),
      actorOf(input),
      input.actorRole,
      'coordinator error before payload assembly',
    )
    return { ok: false, status: 500, error: 'The study review could not complete right now. Try again shortly.' }
  }

  const payloadJson = JSON.stringify(outcome.payload)
  const contentHash = digestOf(outcome.payload)

  // ── Persist exactly one row (P2002 convergence for concurrent duplicates) ──
  // FAILED rows carry a nonce replay key: they are honest history, never
  // occupy the dedupe key, and never block a genuine re-run.
  const persistKey = outcome.status === 'FAILED' ? `${replayKey}:${createHash('sha256').update(randomUUID()).digest('hex').slice(0, 16)}` : replayKey
  let reviewId: string
  let reused = false
  try {
    const row = await db.workforceStudyReview.create({
      data: {
        guestId: input.guestId,
        studentId: input.studentId,
        domain: input.domain,
        scopeKey: outcome.payload.request.scopeKey || (input.courseSlug ?? input.examSlug ?? ''),
        scopeLabel: outcome.payload.request.scopeLabel || 'Study review',
        replayKey: persistKey,
        status: outcome.status,
        payloadJson,
        contentHash,
        adapterId: outcome.adapterId,
        modelCallCount: outcome.modelCallCount,
      },
    })
    reviewId = row.id
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      // A concurrent identical run won the unique replayKey — return its row.
      const winner = await db.workforceStudyReview.findUnique({ where: { replayKey } })
      if (winner) {
        const parsed = studyReviewPayloadSchema.safeParse(JSON.parse(winner.payloadJson))
        if (parsed.success) {
          return { ok: true, response: { reviewId: winner.id, payload: parsed.data, reused: true } }
        }
      }
      // Winner unreadable (should be impossible): honest failure.
      return { ok: false, status: 500, error: 'The study review could not be recorded. Try again shortly.' }
    }
    console.error('[workforce/persist]', err)
    void audit(
      WORKFORCE_AUDIT_ACTION.REVIEW_FAILED,
      WORKFORCE_AUDIT_ENTITY.ACCESS,
      actorOf(input),
      actorOf(input),
      input.actorRole,
      'payload persistence failed after successful computation',
    )
    return { ok: false, status: 500, error: 'The study review could not be recorded. Try again shortly.' }
  }

  // ── Audit the terminal state (best-effort) ─────────────────────────────────
  const auditAction =
    outcome.status === 'COMPLETED'
      ? WORKFORCE_AUDIT_ACTION.REVIEW_COMPLETED
      : outcome.status === 'INSUFFICIENT_EVIDENCE'
        ? WORKFORCE_AUDIT_ACTION.REVIEW_ABSTAINED
        : WORKFORCE_AUDIT_ACTION.REVIEW_FAILED
  // The requested + terminal audits are awaited so the append-only trail is
  // deterministic at return time — audit() itself is best-effort (failures are
  // swallowed and never affect the outcome; the platform convention holds).
  await audit(WORKFORCE_AUDIT_ACTION.REVIEW_REQUESTED, WORKFORCE_AUDIT_ENTITY.REVIEW, reviewId, actorOf(input), input.actorRole, `plan executed; modelCalls ${outcome.modelCallCount}`)
  await audit(auditAction, WORKFORCE_AUDIT_ENTITY.REVIEW, reviewId, actorOf(input), input.actorRole, coarseDetail(outcome.payload))

  return { ok: true, response: { reviewId, payload: outcome.payload, reused } }
}

/** The owner's review history (bounded page, newest first, owner-scoped). */
export async function listStudyReviews(
  ownerWhere: { guestId: string; studentId: string | null },
): Promise<StudyReviewListDTO> {
  const where = ownerWhere.studentId ? { OR: [{ studentId: ownerWhere.studentId }, { guestId: ownerWhere.guestId, studentId: null }] } : { guestId: ownerWhere.guestId, studentId: null }
  const rows = await db.workforceStudyReview.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: REVIEWS_PAGE_SIZE + 1,
    select: { id: true, domain: true, scopeKey: true, scopeLabel: true, status: true, modelCallCount: true, createdAt: true },
  })
  const truncated = rows.length > REVIEWS_PAGE_SIZE
  return {
    reviews: rows.slice(0, REVIEWS_PAGE_SIZE).map(r => ({
      id: r.id,
      domain: r.domain as WorkforceDomain,
      scopeKey: r.scopeKey,
      scopeLabel: r.scopeLabel,
      status: r.status as StudyReviewListDTO['reviews'][number]['status'],
      modelCallCount: r.modelCallCount,
      createdAt: r.createdAt.toISOString(),
    })),
    truncated,
  }
}

/** Fetch ONE review strictly owner-scoped (stranger reads are honest 404s). */
export async function getStudyReview(
  reviewId: string,
  ownerWhere: { guestId: string; studentId: string | null },
  actorRole: string,
): Promise<{ ok: true; payload: StudyReviewPayloadDTO } | { ok: false; status: number; error: string }> {
  const row = await db.workforceStudyReview.findUnique({ where: { id: reviewId } })
  if (!row) return { ok: false, status: 404, error: 'Review not found.' }
  const owned =
    ownerWhere.studentId
      ? row.studentId === ownerWhere.studentId || (row.studentId === null && row.guestId === ownerWhere.guestId)
      : row.guestId === ownerWhere.guestId && row.studentId === null
  if (!owned) return { ok: false, status: 404, error: 'Review not found.' } // indistinguishable from nonexistent
  const parsed = studyReviewPayloadSchema.safeParse(JSON.parse(row.payloadJson))
  if (!parsed.success) return { ok: false, status: 500, error: 'The stored review could not be read.' }
  void audit(
    WORKFORCE_AUDIT_ACTION.REVIEW_ACCESSED,
    WORKFORCE_AUDIT_ENTITY.REVIEW,
    row.id,
    actorOf(ownerWhere),
    actorRole,
    'owner read of stored review',
  )
  return { ok: true, payload: parsed.data }
}

/** Disclosure helper for tests/ops: the replay-window constant in ms. */
export const REPLAY_WINDOW_MS = WORKFORCE_REPLAY_WINDOW_MINUTES * 60_000
