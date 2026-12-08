'use client'

/**
 * BA-1 (BEAN Anywhere) — identity-bound local draft store for in-flight
 * practice attempts.
 *
 * Purpose: a learner's work survives a network interruption without losing
 * ownership, privacy, or truth. The mirror holds ONLY what the runner route
 * itself served for the learner's own started attempt — question text and
 * options as served (the runner payload never contains `correctIndex` or
 * `explanation`), the learner's own answers, and the server-provided timing
 * anchors. It never contains mastery, scores, proofs, or any other learner's
 * data, and it is never placed in a shared cache.
 *
 * Learning-truth rules (BA-1 §4):
 *  - A locally retained response is PENDING until the authoritative server
 *    accepts it. `sync: 'pending-submit'` means exactly that — never
 *    "submitted".
 *  - The server is the only writer of attempt scoring state. Nothing here
 *    computes scores, mastery, or any learning verdict.
 *  - Server rejection never erases local work: `sync: 'rejected'` preserves
 *    the payload with the honest server reason.
 *
 * Identity rules (BA-1 §5):
 *  - Drafts live under a per-guest key (`bean_attempt_drafts_v1_<guestId>`),
 *    so one identity can never read, flush, or inherit another identity's
 *    pending work. Flushing is done by the caller for the CURRENT session's
 *    guestId only; the server re-validates `attempt.guestId` on every sync.
 *  - No session tokens, cookies, or secrets are ever stored here.
 *
 * Storage rules:
 *  - localStorage only (never IndexedDB/Cache Storage — no shared-cache
 *    surface exists in BA-1). When storage is unavailable (private mode,
 *    SSR, tests), a session-only in-memory fallback keeps the API honest
 *    for the current page load; nothing persists and nothing claims to.
 *  - Payload is bounded: at most MAX_DRAFTS_PER_GUEST drafts per identity,
 *    pruned by `savedAt`; expired drafts (past the attempt's server-governed
 *    `endsAt` plus grace plus a pruning buffer) are dropped on write.
 */

import type { AttemptQuestionDTO, AttemptStateDTO } from '@/lib/types'

export const ATTEMPT_DRAFT_SCHEMA_VERSION = 1
export const ATTEMPT_DRAFTS_KEY_PREFIX = 'bean_attempt_drafts_v1_'
export const MAX_DRAFTS_PER_GUEST = 3

/** Mirrors the server's own auto-submit grace (120s in the attempts route);
 *  kept here only for local PRUNING arithmetic — the server always decides
 *  real timing validity at sync time. */
const SERVER_GRACE_MS = 120_000
/** A draft past `endsAt + grace + buffer` is pruned on the next write. The
 *  buffer is deliberately generous (untimed attempts get a far-future
 *  `endsAt` from the server); the cap bounds storage regardless. */
const DRAFT_PRUNE_BUFFER_MS = 24 * 60 * 60 * 1000

export type AttemptDraftSyncState = 'clean' | 'pending-autosave' | 'pending-submit' | 'rejected'

export interface AttemptDraftSubmitPayload {
  answers: Record<string, number>
  timeSpentSec: number
}

export interface AttemptDraft {
  schemaVersion: number
  guestId: string
  attemptId: string
  /** ISO timestamp of the last local save — shown honestly as "last saved". */
  savedAt: string
  source: AttemptStateDTO['source']
  title: string
  examLabel: string
  documentId: string | null
  riisheTestId: string | null
  config: AttemptStateDTO['config']
  /** Exactly as served by GET /api/attempts/[id] — no `correctIndex`, no
   *  `explanation` (structurally absent from the runner payload). */
  questions: AttemptQuestionDTO[]
  /** Server-provided clock anchor from the last successful runner load. */
  serverNowOffsetMs: number
  /** Server-provided absolute deadline (startedAt + duration, or the
   *  server's far-future value for untimed attempts). Never derived from
   *  the device clock. */
  endsAt: number
  /** Last answer set the SERVER confirmed via autosave (or the resume set
   *  it served). Used for honest dirty-state detection. */
  savedAnswers: Record<string, number>
  /** Current local answers, including changes not yet synced. */
  draftAnswers: Record<string, number>
  markedQuestionIds: string[]
  current: number
  sync: AttemptDraftSyncState
  /** Retained verbatim when a submit attempt failed on the network — the
   *  exact payload that will be re-sent. Present only while
   *  `sync === 'pending-submit'` (or `'rejected'`, preserved with the work). */
  submitPayload: AttemptDraftSubmitPayload | null
  /** Set only when the SERVER rejected a submission (4xx). Network failures
   *  never produce a rejection — they stay pending. */
  rejection: { status: number; message: string } | null
}

/** Session-only fallback when localStorage is unavailable. Never persisted;
 *  keeps the module usable in SSR/tests without pretending to persist. */
const memoryStore = new Map<string, string>()

function storageAvailable(): boolean {
  try {
    return typeof window !== 'undefined' && !!window.localStorage
  } catch {
    return false
  }
}

function readRaw(key: string): string | null {
  try {
    if (storageAvailable()) return window.localStorage.getItem(key)
    return memoryStore.get(key) ?? null
  } catch {
    return memoryStore.get(key) ?? null
  }
}

function writeRaw(key: string, value: string): void {
  try {
    if (storageAvailable()) {
      window.localStorage.setItem(key, value)
      return
    }
  } catch {
    // fall through to memory (quota exceeded, private mode, …)
  }
  memoryStore.set(key, value)
}

function removeRaw(key: string): void {
  try {
    if (storageAvailable()) window.localStorage.removeItem(key)
  } catch {
    // ignore
  }
  memoryStore.delete(key)
}

function draftsKey(guestId: string): string {
  return `${ATTEMPT_DRAFTS_KEY_PREFIX}${guestId}`
}

function isExpired(draft: AttemptDraft, now: number): boolean {
  return now > draft.endsAt + SERVER_GRACE_MS + DRAFT_PRUNE_BUFFER_MS
}

function parseStore(raw: string | null): Record<string, AttemptDraft> {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw) as Record<string, AttemptDraft>
    if (!parsed || typeof parsed !== 'object') return {}
    return parsed
  } catch {
    return {}
  }
}

/** Drop drafts that are expired, schema-mismatched, or beyond the per-guest
 *  cap (oldest `savedAt` first). Returns the pruned map. */
function pruneDrafts(map: Record<string, AttemptDraft>, now: number): Record<string, AttemptDraft> {
  const kept: AttemptDraft[] = []
  for (const draft of Object.values(map)) {
    if (!draft || draft.schemaVersion !== ATTEMPT_DRAFT_SCHEMA_VERSION) continue
    if (isExpired(draft, now)) continue
    kept.push(draft)
  }
  kept.sort((a, b) => (a.savedAt < b.savedAt ? 1 : a.savedAt > b.savedAt ? -1 : 0))
  const out: Record<string, AttemptDraft> = {}
  for (const draft of kept.slice(0, MAX_DRAFTS_PER_GUEST)) out[draft.attemptId] = draft
  return out
}

/** Create or update the identity-bound draft for one attempt. Purely local;
 *  never touches the network. Returns the stored draft, or null when the
 *  caller's identity is missing (never writes an unowned draft). */
export function saveAttemptDraft(
  guestId: string,
  draft: Omit<AttemptDraft, 'schemaVersion'> & { schemaVersion?: number },
): AttemptDraft | null {
  if (!guestId || !draft?.attemptId) return null
  const key = draftsKey(guestId)
  const full: AttemptDraft = {
    ...draft,
    schemaVersion: ATTEMPT_DRAFT_SCHEMA_VERSION,
    guestId,
    savedAt: draft.savedAt || new Date().toISOString(),
  }
  // Insert FIRST, prune AFTER — the stored set is bounded to the cap even
  // while a new draft is being written (prune-then-insert could leave the
  // map one item over the cap).
  const map = parseStore(readRaw(key))
  map[full.attemptId] = full
  writeRaw(key, JSON.stringify(pruneDrafts(map, Date.now())))
  return full
}

/** Load the draft for (guestId, attemptId) — or null when absent, expired,
 *  schema-mismatched, or identity-mismatched. Reads ONLY the caller's own
 *  per-guest key. */
export function loadAttemptDraft(guestId: string, attemptId: string): AttemptDraft | null {
  if (!guestId || !attemptId) return null
  const map = pruneDrafts(parseStore(readRaw(draftsKey(guestId))), Date.now())
  const draft = map[attemptId]
  if (!draft) return null
  if (draft.guestId !== guestId || draft.attemptId !== attemptId) return null
  if (isExpired(draft, Date.now())) return null
  return draft
}

/** Remove the draft after the server has accepted the submission (or the
 *  learner explicitly abandons the flow). */
export function deleteAttemptDraft(guestId: string, attemptId: string): void {
  if (!guestId || !attemptId) return
  const key = draftsKey(guestId)
  const map = parseStore(readRaw(key))
  if (!(attemptId in map)) return
  delete map[attemptId]
  writeRaw(key, JSON.stringify(map))
}

/** Honest dirty check: does the local draft hold answers the server has not
 *  confirmed (autosave or submit)? */
export function draftHasUnsyncedAnswers(draft: AttemptDraft): boolean {
  const saved = draft.savedAnswers ?? {}
  const local = draft.draftAnswers ?? {}
  const savedKeys = Object.keys(saved)
  if (savedKeys.length !== Object.keys(local).length) return true
  for (const k of savedKeys) if (saved[k] !== local[k]) return true
  return false
}

/** Best-effort local estimate of remaining time using ONLY the server's
 *  stored anchors. Used to render the offline mirror's clock; never trusted
 *  for timing validity (the server re-checks at sync). */
export function draftRemainingSec(draft: AttemptDraft, nowMs: number): number {
  return Math.max(0, Math.round((draft.endsAt - (nowMs + draft.serverNowOffsetMs)) / 1000))
}

/** Rebuild the runner DTO from the draft. The mirror contains exactly the
 *  fields the runner route served; `serverNow` is approximated with the
 *  stored offset and is only ever a display anchor. */
export function draftToAttemptState(draft: AttemptDraft): AttemptStateDTO {
  return {
    id: draft.attemptId,
    title: draft.title,
    examLabel: draft.examLabel,
    status: 'IN_PROGRESS',
    source: draft.source,
    documentId: draft.documentId,
    riisheTestId: draft.riisheTestId,
    config: draft.config,
    serverNow: Date.now() + draft.serverNowOffsetMs,
    endsAt: draft.endsAt,
    answeredCount: Object.keys(draft.draftAnswers ?? {}).length,
    savedAnswers: { ...(draft.draftAnswers ?? {}) },
    questions: draft.questions,
  }
}

/** Build a draft from a freshly served runner state (the connected path —
 *  this is the explicit "prepare" moment: the learner's own started attempt
 *  becomes recoverable across an interruption). */
export function attemptStateToDraft(
  guestId: string,
  attemptId: string,
  state: AttemptStateDTO,
  extra?: Partial<Pick<AttemptDraft, 'draftAnswers' | 'markedQuestionIds' | 'current' | 'sync' | 'submitPayload' | 'rejection'>>,
): Omit<AttemptDraft, 'schemaVersion'> {
  return {
    guestId,
    attemptId,
    savedAt: new Date().toISOString(),
    source: state.source,
    title: state.title,
    examLabel: state.examLabel,
    documentId: state.documentId,
    riisheTestId: state.riisheTestId,
    config: state.config,
    questions: state.questions,
    serverNowOffsetMs: state.serverNow - Date.now(),
    endsAt: state.endsAt,
    savedAnswers: { ...(state.savedAnswers ?? {}) },
    draftAnswers: { ...(extra?.draftAnswers ?? state.savedAnswers ?? {}) },
    markedQuestionIds: extra?.markedQuestionIds ?? [],
    current: extra?.current ?? 0,
    sync: extra?.sync ?? 'clean',
    submitPayload: extra?.submitPayload ?? null,
    rejection: extra?.rejection ?? null,
  }
}
