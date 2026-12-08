// ─── BA-1 (BEAN Anywhere) — safe reconciliation of locally retained work ─────
// Proves the flush contract: pending submit first, single-flight, idempotent
// duplicate handling, honest network-vs-server classification (a NETWORK
// failure keeps work pending, only a SERVER verdict can reject), rejection
// preserves the local payload, and no offline path ever creates a second
// server attempt.

import { describe, it, expect, beforeEach } from 'bun:test'
import { flushAttemptDraft, isLikelyNetworkError, subscribeToReconnect } from '@/lib/offline/flush'
import { ATTEMPT_DRAFT_SCHEMA_VERSION, type AttemptDraft } from '@/lib/offline/attempt-draft'

const GUEST = 'guest-flush-0000001'
const ATTEMPT = 'att-flush-1'

let draft: AttemptDraft | null
let saved: AttemptDraft | null
let deleted = 0

function makeDraft(extra: Partial<AttemptDraft> = {}): AttemptDraft {
  return {
    schemaVersion: ATTEMPT_DRAFT_SCHEMA_VERSION,
    guestId: GUEST,
    attemptId: ATTEMPT,
    savedAt: new Date().toISOString(),
    source: 'BANK',
    title: 'QA Topic — Topic Practice',
    examLabel: 'QA Exam',
    documentId: null,
    riisheTestId: null,
    config: { count: 2, durationMin: 30, marksPerQuestion: 1, negativeMark: 0 },
    questions: [
      { id: 'q-1', text: 'Q1?', options: ['a', 'b'] },
      { id: 'q-2', text: 'Q2?', options: ['a', 'b', 'c'] },
    ],
    serverNowOffsetMs: 0,
    endsAt: Date.now() + 30 * 60 * 1000,
    savedAnswers: {},
    draftAnswers: { 'q-1': 0 },
    markedQuestionIds: [],
    current: 0,
    sync: 'pending-submit',
    submitPayload: { answers: { 'q-1': 0, 'q-2': 1 }, timeSpentSec: 120 },
    rejection: null,
    ...extra,
  }
}

beforeEach(() => {
  draft = makeDraft()
  saved = null
  deleted = 0
})

const params = (ops: { submitAttempt: (...a: unknown[]) => Promise<unknown>; autosaveAttempt: (...a: unknown[]) => Promise<unknown> }) => ({
  guestId: GUEST,
  attemptId: ATTEMPT,
  ops,
  getDraft: () => draft,
  saveDraft: (d: AttemptDraft) => { saved = d; draft = d },
  deleteDraft: () => { deleted += 1; draft = null },
})

describe('BA-1 flush — pending submission reconciliation', () => {
  it('sends the retained payload verbatim and deletes the draft when the server accepts', async () => {
    const calls: unknown[][] = []
    const outcome = await flushAttemptDraft(params({
      submitAttempt: async (...a: unknown[]) => { calls.push(a); return { resultUrl: `#/result/${ATTEMPT}` } },
      autosaveAttempt: async () => { throw new Error('should not autosave during a pending submit') },
    }))
    expect(outcome).toEqual({ action: 'submitted', duplicate: false })
    expect(calls).toHaveLength(1)
    expect(calls[0]).toEqual([ATTEMPT, GUEST, { 'q-1': 0, 'q-2': 1 }, 120])
    expect(deleted).toBe(1)
  })

  it('treats duplicate:true as an idempotent success — no second server attempt is implied or needed', async () => {
    let submissions = 0
    const outcome = await flushAttemptDraft(params({
      submitAttempt: async () => { submissions += 1; return { resultUrl: `#/result/${ATTEMPT}`, duplicate: true } },
      autosaveAttempt: async () => ({}),
    }))
    expect(outcome).toEqual({ action: 'submitted', duplicate: true })
    expect(submissions).toBe(1)
    expect(deleted).toBe(1)
  })

  it('a NETWORK failure keeps the work pending — never rejected, never erased', async () => {
    const outcome = await flushAttemptDraft(params({
      submitAttempt: async () => { throw new TypeError('Failed to fetch') },
      autosaveAttempt: async () => ({}),
    }))
    expect(outcome).toEqual({ action: 'offline' })
    expect(deleted).toBe(0)
    expect(draft?.sync).toBe('pending-submit')
    expect(draft?.submitPayload).toEqual({ answers: { 'q-1': 0, 'q-2': 1 }, timeSpentSec: 120 })
  })

  it('a SERVER rejection preserves the local payload and records the honest reason', async () => {
    const outcome = await flushAttemptDraft(params({
      submitAttempt: async () => { throw new Error('Request failed (409)') },
      autosaveAttempt: async () => ({}),
    }))
    expect(outcome).toEqual({ action: 'rejected', status: 409, message: 'Request failed (409)' })
    expect(deleted).toBe(0)
    expect(draft?.sync).toBe('rejected')
    expect(draft?.rejection?.status).toBe(409)
    expect(draft?.submitPayload).not.toBeNull() // the work survives the rejection
  })

  it('identity mismatch is refused without touching the network', async () => {
    draft = makeDraft({ guestId: 'someone-else-00001' })
    let called = 0
    const outcome = await flushAttemptDraft(params({
      submitAttempt: async () => { called += 1; return {} },
      autosaveAttempt: async () => {},
    }))
    expect(outcome).toEqual({ action: 'none' })
    expect(called).toBe(0)
    expect(deleted).toBe(0)
  })
})

describe('BA-1 flush — pending autosave reconciliation', () => {
  it('pushes unsynced answers and marks them server-confirmed', async () => {
    draft = makeDraft({ sync: 'pending-autosave', submitPayload: null, savedAnswers: {}, draftAnswers: { 'q-1': 1 } })
    const pushed: Record<string, number>[] = []
    const outcome = await flushAttemptDraft(params({
      submitAttempt: async () => ({}),
      autosaveAttempt: async (_id, _guest, answers) => { pushed.push(answers as Record<string, number>); return { ok: true } },
    }))
    expect(outcome).toEqual({ action: 'autosaved' })
    expect(pushed).toEqual([{ 'q-1': 1 }])
    expect(draft?.sync).toBe('clean')
    expect(draft?.savedAnswers).toEqual({ 'q-1': 1 })
  })

  it('does nothing when the draft is already clean and synced (no churn)', async () => {
    draft = makeDraft({ sync: 'clean', submitPayload: null, savedAnswers: { 'q-1': 0 }, draftAnswers: { 'q-1': 0 } })
    let called = 0
    const outcome = await flushAttemptDraft(params({
      submitAttempt: async () => { called += 1; return {} },
      autosaveAttempt: async () => { called += 1; return {} },
    }))
    expect(outcome).toEqual({ action: 'none' })
    expect(called).toBe(0)
  })

  it('a failed autosave during an outage keeps the answers local and pending', async () => {
    draft = makeDraft({ sync: 'pending-autosave', submitPayload: null, savedAnswers: {}, draftAnswers: { 'q-1': 1 } })
    const outcome = await flushAttemptDraft(params({
      submitAttempt: async () => ({}),
      autosaveAttempt: async () => { throw new TypeError('Load failed') },
    }))
    expect(outcome).toEqual({ action: 'offline' })
    expect(draft?.sync).toBe('pending-autosave')
    expect(draft?.draftAnswers).toEqual({ 'q-1': 1 })
  })
})

describe('BA-1 flush — honest network classification', () => {
  it('isLikelyNetworkError separates transport failures from server verdicts', () => {
    expect(isLikelyNetworkError(new TypeError('Failed to fetch'), false)).toBe(true)
    expect(isLikelyNetworkError(new Error('Load failed'), false)).toBe(true)
    expect(isLikelyNetworkError(new Error('fetch failed'), false)).toBe(true)
    expect(isLikelyNetworkError(new Error('Request failed (409)'), false)).toBe(false)
    expect(isLikelyNetworkError(new Error('Attempt not found'), false)).toBe(false)
    expect(isLikelyNetworkError(new Error('weird'), true)).toBe(true) // offline signal wins
  })

  it('classifies by navigator.onLine === false without fabricating server verdicts', () => {
    const original = globalThis.navigator
    Object.defineProperty(globalThis, 'navigator', { value: { ...original, onLine: false }, configurable: true })
    expect(isLikelyNetworkError(new Error('anything'), false)).toBe(true)
    Object.defineProperty(globalThis, 'navigator', { value: original, configurable: true })
  })
})

describe('BA-1 flush — single-flight and guards', () => {
  it('refuses a concurrent second flush for the same attempt (no parallel duplicate requests)', async () => {
    let release!: () => void
    const gate = new Promise<void>(resolve => { release = resolve })
    let submissions = 0
    const first = flushAttemptDraft(params({
      submitAttempt: async () => { submissions += 1; await gate; return {} },
      autosaveAttempt: async () => {},
    }))
    // Wait for the first flush to reach the in-flight submit.
    await new Promise(r => setTimeout(r, 10))
    const second = await flushAttemptDraft(params({
      submitAttempt: async () => { submissions += 1; return {} },
      autosaveAttempt: async () => {},
    }))
    expect(second).toEqual({ action: 'none' })
    release()
    const firstOutcome = await first
    expect(firstOutcome).toEqual({ action: 'submitted', duplicate: false })
    expect(submissions).toBe(1)
  })

  it('subscribeToReconnect registers only the platform online event (no timers, no polling)', () => {
    let fired = 0
    const unsub = subscribeToReconnect(() => { fired += 1 })
    // The subscription must be a real unsubscribe function and idempotent-safe.
    expect(typeof unsub).toBe('function')
    unsub()
    unsub()
    expect(fired).toBe(0) // never fires without a platform event
  })
})
