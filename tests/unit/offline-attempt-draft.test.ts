// ─── BA-1 (BEAN Anywhere) — identity-bound attempt draft store ───────────────
// Proves the local mirror is: schema-versioned, identity-bound (one guest can
// never read or inherit another guest's pending work), bounded, expirable,
// and — critically for the learning-truth and content-protection rules —
// STRUCTURALLY FREE of answer keys (no correctIndex / explanation can ever
// enter storage, because the runner payload never carries them).

import { describe, it, expect, beforeEach } from 'bun:test'
import {
  ATTEMPT_DRAFT_SCHEMA_VERSION,
  ATTEMPT_DRAFTS_KEY_PREFIX,
  MAX_DRAFTS_PER_GUEST,
  attemptStateToDraft,
  deleteAttemptDraft,
  draftHasUnsyncedAnswers,
  draftRemainingSec,
  draftToAttemptState,
  loadAttemptDraft,
  saveAttemptDraft,
  type AttemptDraft,
} from '@/lib/offline/attempt-draft'
import type { AttemptStateDTO } from '@/lib/types'

// ─── Storage harness: a fresh persistent store per test, wired as
// `window.localStorage` (the module prefers it whenever present, which is
// what a real browser session provides across refreshes). ───
function makeStorage() {
  const map = new Map<string, string>()
  return {
    getItem: (k: string) => (map.has(k) ? (map.get(k) as string) : null),
    setItem: (k: string, v: string) => { map.set(k, String(v)) },
    removeItem: (k: string) => { map.delete(k) },
    clear: () => map.clear(),
    _map: map,
  }
}

let storage: ReturnType<typeof makeStorage>

const GUEST_A = 'guest-a-0000000001'
const GUEST_B = 'guest-b-0000000002'
const ATTEMPT = 'att-offline-1'

function runnerState(overrides: Partial<AttemptStateDTO> = {}): AttemptStateDTO {
  return {
    id: ATTEMPT,
    title: 'QA Topic — Topic Practice',
    examLabel: 'QA Exam',
    status: 'IN_PROGRESS',
    source: 'BANK',
    documentId: null,
    riisheTestId: null,
    config: { count: 3, durationMin: 60, marksPerQuestion: 2, negativeMark: 0.5 },
    serverNow: Date.now(),
    endsAt: Date.now() + 60 * 60 * 1000,
    answeredCount: 0,
    savedAnswers: {},
    questions: [
      { id: 'q-1', text: 'What is 2+2?', options: ['3', '4', '5', '6'] },
      { id: 'q-2', text: 'What is 3+3?', options: ['5', '6', '7'] },
      { id: 'q-3', text: 'What is 4+4?', options: ['7', '8', '9', '10'] },
    ],
    ...overrides,
  }
}

function baseDraft(extra: Partial<AttemptDraft> = {}): AttemptDraft {
  const state = runnerState()
  return {
    schemaVersion: ATTEMPT_DRAFT_SCHEMA_VERSION,
    guestId: GUEST_A,
    attemptId: ATTEMPT,
    savedAt: new Date().toISOString(),
    source: state.source,
    title: state.title,
    examLabel: state.examLabel,
    documentId: state.documentId,
    riisheTestId: state.riisheTestId,
    config: state.config,
    questions: state.questions,
    serverNowOffsetMs: 0,
    endsAt: state.endsAt,
    savedAnswers: {},
    draftAnswers: { 'q-1': 1 },
    markedQuestionIds: [],
    current: 0,
    sync: 'pending-autosave',
    submitPayload: null,
    rejection: null,
    ...extra,
  }
}

beforeEach(() => {
  storage = makeStorage()
  ;(globalThis as Record<string, unknown>).window = { localStorage: storage }
})

describe('BA-1 attempt draft store — persistence and identity', () => {
  it('round-trips a draft across a "refresh" (save → load via storage)', () => {
    const saved = saveAttemptDraft(GUEST_A, baseDraft())
    expect(saved).not.toBeNull()
    expect(storage._map.has(`${ATTEMPT_DRAFTS_KEY_PREFIX}${GUEST_A}`)).toBe(true)
    const loaded = loadAttemptDraft(GUEST_A, ATTEMPT)
    expect(loaded).not.toBeNull()
    expect(loaded?.attemptId).toBe(ATTEMPT)
    expect(loaded?.guestId).toBe(GUEST_A)
    expect(loaded?.draftAnswers).toEqual({ 'q-1': 1 })
    expect(loaded?.questions).toHaveLength(3)
    expect(loaded?.sync).toBe('pending-autosave')
  })

  it('is identity-bound: guest B can never read or inherit guest A\'s draft', () => {
    saveAttemptDraft(GUEST_A, baseDraft())
    expect(loadAttemptDraft(GUEST_B, ATTEMPT)).toBeNull()
    // And writes stay under separate keys.
    saveAttemptDraft(GUEST_B, baseDraft({ draftAnswers: { 'q-2': 0 } }))
    const a = loadAttemptDraft(GUEST_A, ATTEMPT)
    const b = loadAttemptDraft(GUEST_B, ATTEMPT)
    expect(a?.draftAnswers).toEqual({ 'q-1': 1 })
    expect(b?.draftAnswers).toEqual({ 'q-2': 0 })
  })

  it('refuses to load a stored draft whose guestId does not match the caller', () => {
    const tampered = baseDraft({ guestId: GUEST_B })
    saveAttemptDraft(GUEST_A, tampered)
    // Force the stored row's identity to disagree with the key it lives under.
    const key = `${ATTEMPT_DRAFTS_KEY_PREFIX}${GUEST_A}`
    const map = JSON.parse(storage._map.get(key) as string) as Record<string, AttemptDraft>
    map[ATTEMPT].guestId = GUEST_B
    storage._map.set(key, JSON.stringify(map))
    expect(loadAttemptDraft(GUEST_A, ATTEMPT)).toBeNull()
  })

  it('rejects schema-version mismatches (future/foreign formats are pruned, never rendered)', () => {
    // Simulate a foreign/future format by writing raw storage content —
    // saveAttemptDraft stamps its own schema version, so a real writer can
    // never produce a mismatched row.
    const key = `${ATTEMPT_DRAFTS_KEY_PREFIX}${GUEST_A}`
    storage._map.set(key, JSON.stringify({ [ATTEMPT]: { ...baseDraft(), schemaVersion: 99 } }))
    expect(loadAttemptDraft(GUEST_A, ATTEMPT)).toBeNull()
  })

  it('deletes cleanly after the server accepts the submission', () => {
    saveAttemptDraft(GUEST_A, baseDraft())
    deleteAttemptDraft(GUEST_A, ATTEMPT)
    expect(loadAttemptDraft(GUEST_A, ATTEMPT)).toBeNull()
    deleteAttemptDraft(GUEST_A, ATTEMPT) // idempotent, no throw
  })
})

describe('BA-1 attempt draft store — expiry and bounds', () => {
  it('expires drafts past the attempt window (server truth governs validity; this is pruning only)', () => {
    const longGone = baseDraft({ endsAt: Date.now() - 48 * 60 * 60 * 1000 })
    saveAttemptDraft(GUEST_A, longGone)
    expect(loadAttemptDraft(GUEST_A, ATTEMPT)).toBeNull()
  })

  it('caps drafts per identity, keeping the most recent (bounded storage)', () => {
    for (let i = 0; i < MAX_DRAFTS_PER_GUEST + 2; i++) {
      saveAttemptDraft(GUEST_A, baseDraft({
        attemptId: `att-cap-${i}`,
        savedAt: new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString(),
      }))
    }
    const key = `${ATTEMPT_DRAFTS_KEY_PREFIX}${GUEST_A}`
    const map = JSON.parse(storage._map.get(key) as string) as Record<string, AttemptDraft>
    expect(Object.keys(map).length).toBe(MAX_DRAFTS_PER_GUEST)
    // The newest three survive; the two oldest are pruned.
    expect(map[`att-cap-${MAX_DRAFTS_PER_GUEST + 1}`]).toBeDefined()
    expect(map['att-cap-0']).toBeUndefined()
  })
})

describe('BA-1 attempt draft store — honest sync-state helpers', () => {
  it('draftHasUnsyncedAnswers is truthful in both directions', () => {
    expect(draftHasUnsyncedAnswers(baseDraft({ savedAnswers: { 'q-1': 1 }, draftAnswers: { 'q-1': 1 } }))).toBe(false)
    expect(draftHasUnsyncedAnswers(baseDraft({ savedAnswers: { 'q-1': 1 }, draftAnswers: { 'q-1': 2 } }))).toBe(true)
    expect(draftHasUnsyncedAnswers(baseDraft({ savedAnswers: {}, draftAnswers: { 'q-1': 1 } }))).toBe(true)
  })

  it('draftRemainingSec uses ONLY the server-provided anchors', () => {
    const offset = 5_000 // server is 5s ahead of the device
    const draft = baseDraft({ serverNowOffsetMs: offset, endsAt: Date.now() + offset + 60_000 })
    const remaining = draftRemainingSec(draft, Date.now())
    expect(remaining).toBeGreaterThan(55)
    expect(remaining).toBeLessThanOrEqual(61)
  })
})

describe('BA-1 — learning-truth: no answer key can ever enter offline storage', () => {
  it('attemptStateToDraft keeps exactly the served runner payload (no correctIndex, no explanation)', () => {
    const state = runnerState()
    const draft = attemptStateToDraft(GUEST_A, ATTEMPT, state, { draftAnswers: { 'q-1': 1 }, sync: 'pending-autosave' })
    const saved = saveAttemptDraft(GUEST_A, draft)
    expect(saved).not.toBeNull()
    const raw = storage._map.get(`${ATTEMPT_DRAFTS_KEY_PREFIX}${GUEST_A}`) as string
    expect(raw).not.toContain('correctIndex')
    expect(raw).not.toContain('explanation')
    expect(raw).not.toContain('isCorrect')
  })

  it('draftToAttemptState rebuilds an honest IN_PROGRESS runner state (server-less, no verdicts)', () => {
    const draft = baseDraft({ draftAnswers: { 'q-1': 1, 'q-2': 1 } })
    const state = draftToAttemptState(draft)
    expect(state.status).toBe('IN_PROGRESS')
    expect(state.answeredCount).toBe(2)
    expect(state.savedAnswers).toEqual({ 'q-1': 1, 'q-2': 1 })
    expect(state.questions).toEqual(draft.questions)
    expect(state.questions.every(q => !('correctIndex' in q))).toBe(true)
  })

  it('the draft never stores tokens, cookies, or secrets — only attempt fields', () => {
    saveAttemptDraft(GUEST_A, baseDraft({ submitPayload: { answers: { 'q-1': 0 }, timeSpentSec: 42 } }))
    const raw = storage._map.get(`${ATTEMPT_DRAFTS_KEY_PREFIX}${GUEST_A}`) as string
    const banned = ['bean_session', 'token', 'password', 'cookie', 'authorization']
    for (const b of banned) {
      expect(raw.toLowerCase()).not.toContain(b)
    }
  })
})

describe('BA-1 — storage-unavailable fallback stays session-only and honest', () => {
  it('degrades to the in-memory session store without crashing or persisting', () => {
    ;(globalThis as Record<string, unknown>).window = {}
    // No localStorage property at all → storageAvailable() false → memory.
    const saved = saveAttemptDraft(GUEST_A, baseDraft())
    expect(saved).not.toBeNull()
    expect(loadAttemptDraft(GUEST_A, ATTEMPT)).not.toBeNull() // same page/session
    // Restore storage for the next test.
    storage = makeStorage()
    ;(globalThis as Record<string, unknown>).window = { localStorage: storage }
    expect(loadAttemptDraft(GUEST_A, ATTEMPT)).toBeNull() // nothing leaked into real storage
  })
})
