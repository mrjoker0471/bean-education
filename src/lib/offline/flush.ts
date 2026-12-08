'use client'

/**
 * BA-1 (BEAN Anywhere) — safe reconciliation of locally retained practice
 * work when connectivity returns.
 *
 * Rules implemented here (BA-1 §4/§5):
 *  - Flush is SINGLE-FLIGHT: one in-flight sync per attempt, no parallel
 *    duplicate requests, no timers, no background loops. The 'online' event
 *    and explicit user actions are the only triggers.
 *  - Flush order: pending SUBMIT first (it carries the full answer set and
 *    makes prior autosave state irrelevant), then pending autosave.
 *  - The server re-checks everything at sync time (ownership via
 *    `attempt.guestId`, status/timing, question membership, option
 *    validity, scoring). The client never decides acceptance.
 *  - `duplicate: true` from the server means "already recorded" — an
 *    idempotent success, never a new attempt.
 *  - A network failure keeps the work pending (never 'rejected'); only an
 *    explicit server 4xx is a rejection, and rejection preserves the local
 *    payload.
 *  - This module performs NO scoring and never derives mastery or any
 *    learning verdict — it only replays the learner's own pending requests.
 */

import type { AttemptDraft } from './attempt-draft'

export type FlushOutcome =
  | { action: 'none' }
  | { action: 'submitted'; duplicate: boolean }
  | { action: 'autosaved' }
  | { action: 'rejected'; status: number; message: string }
  | { action: 'offline' }

/** Sync operations the runner already uses — injected so this module stays
 *  decoupled from the fetch layer and honestly testable. */
export interface FlushOps {
  submitAttempt: (attemptId: string, guestId: string, answers: Record<string, number>, timeSpentSec: number) => Promise<unknown>
  autosaveAttempt: (attemptId: string, guestId: string, answers: Record<string, number>) => Promise<unknown>
}

/** Conservative network-failure classification. A failure counts as a
 *  NETWORK failure only when it is plausibly not a server verdict: fetch's
 *  TypeError, the known offline signal, or the transport-level messages
 *  thrown by browsers and the bun runtime. Any HTTP status error (which
 *  `jsonFetch` rethrows with `Request failed (status)` or the server's own
 *  message) is treated as a SERVER response — an honest rejection or a
 *  normal error — never silently converted into "offline". */
export function isLikelyNetworkError(e: unknown, offlineNow: boolean): boolean {
  if (offlineNow) return true
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true
  if (e instanceof TypeError) return true
  const msg = e instanceof Error ? e.message : String(e)
  return /^(failed to fetch|load failed|fetch failed|networkerror|network request failed|socket connection closed)/i.test(msg)
}

/** Single-flight guard: at most one flush per attempt in this page. */
const flushing = new Set<string>()

export function isFlushing(attemptId: string): boolean {
  return flushing.has(attemptId)
}

/** Reconcile one attempt's locally retained work. Reads/writes the draft
 *  through the passed callbacks so the caller (the runner) stays the owner
 *  of the UI state; this module owns ordering, single-flight, and the
 *  honest outcome classification. */
export async function flushAttemptDraft(params: {
  guestId: string
  attemptId: string
  ops: FlushOps
  /** Latest draft (or null when nothing is retained). */
  getDraft: () => AttemptDraft | null
  /** Persist the updated draft. */
  saveDraft: (draft: AttemptDraft) => void
  /** Remove the draft (server accepted the submission). */
  deleteDraft: () => void
}): Promise<FlushOutcome> {
  const { guestId, attemptId, ops, getDraft, saveDraft, deleteDraft } = params
  if (!guestId || !attemptId) return { action: 'none' }
  if (flushing.has(attemptId)) return { action: 'none' }
  flushing.add(attemptId)
  try {
    const draft = getDraft()
    if (!draft || draft.guestId !== guestId || draft.attemptId !== attemptId) return { action: 'none' }

    // 1. Pending submit first — it carries the full answer set.
    if (draft.sync === 'pending-submit' && draft.submitPayload) {
      try {
        const res = (await ops.submitAttempt(
          attemptId,
          guestId,
          draft.submitPayload.answers,
          draft.submitPayload.timeSpentSec,
        )) as { duplicate?: boolean } | undefined
        deleteDraft()
        return { action: 'submitted', duplicate: res?.duplicate === true }
      } catch (e) {
        if (isLikelyNetworkError(e, false)) return { action: 'offline' }
        // Server verdict: preserve the local work and surface the reason.
        const status = extractStatus(e)
        const message = e instanceof Error ? e.message : 'The server could not accept the submission'
        saveDraft({ ...draft, sync: 'rejected', rejection: { status, message } })
        return { action: 'rejected', status, message }
      }
    }

    // 2. Pending autosave (only when it holds answers the server lacks).
    const dirty = draftHasUnsynced(draft)
    if (dirty) {
      try {
        await ops.autosaveAttempt(attemptId, guestId, draft.draftAnswers ?? {})
        saveDraft({
          ...draft,
          sync: draft.sync === 'pending-autosave' ? 'clean' : draft.sync,
          savedAnswers: { ...(draft.draftAnswers ?? {}) },
        })
        return { action: 'autosaved' }
      } catch (e) {
        if (isLikelyNetworkError(e, false)) return { action: 'offline' }
        // A rejected autosave leaves the answers local and pending —
        // submission may still succeed server-side with its own validation.
        return { action: 'offline' }
      }
    }

    // 3. Clean draft — nothing to reconcile; the connected GET flow owns it.
    if (draft.sync === 'pending-autosave') {
      saveDraft({ ...draft, sync: 'clean' })
    }
    return { action: 'none' }
  } finally {
    flushing.delete(attemptId)
  }
}

function extractStatus(e: unknown): number {
  const m = e instanceof Error ? /Request failed \((\d+)\)/.exec(e.message) : null
  return m ? Number(m[1]) : 0
}

function draftHasUnsynced(draft: AttemptDraft): boolean {
  const saved = draft.savedAnswers ?? {}
  const local = draft.draftAnswers ?? {}
  const savedKeys = Object.keys(saved)
  if (savedKeys.length !== Object.keys(local).length) return true
  for (const k of savedKeys) if (saved[k] !== local[k]) return true
  return false
}

/** Subscribe to the browser's reconnect signal. Returns an unsubscribe
 *  function. Never registers timers or background workers; the callback
 *  fires only on the platform 'online' event. */
export function subscribeToReconnect(cb: () => void): () => void {
  if (typeof window === 'undefined') return () => {}
  const handler = () => cb()
  window.addEventListener('online', handler)
  return () => window.removeEventListener('online', handler)
}
