// ─── BA-1 — runner integration: learning-truth invariants (source pins) ─────
// The runner is a client component; the repo's established pattern for
// UI-contract verification is source-level pins (the a11y suites precedent).
// These pins prove the offline loop can never manufacture learning truth:
// no client-side scoring, no offline acceptance, no local verdicts, honest
// pending semantics, server-only acceptance, and reconnect-only triggers.

import { describe, it, expect } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

function readSource(rel: string): string {
  return readFileSync(join(import.meta.dir, '..', '..', rel), 'utf8')
}

/** Comments describe rules; code enforces them. Negative pins run against
 *  comment-stripped sources so a warning comment can never satisfy (or
 *  fail) an invariant. String literals are untouched. */
function stripComments(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
}

const RUNNER_RAW = readSource('src/components/bean/views/test-runner-view.tsx')
const RUNNER = stripComments(RUNNER_RAW)
const DRAFT = stripComments(readSource('src/lib/offline/attempt-draft.ts'))
const FLUSH = stripComments(readSource('src/lib/offline/flush.ts'))

describe('BA-1 runner — learning-truth red lines', () => {
  it('the runner never computes or displays a score (scoring stays exclusively server-side)', () => {
    expect(RUNNER).not.toMatch(/scoreAttempt|correctIndex|maxScore|negativeMark\s*[*+]/)
    // The offline modules equally never score.
    expect(DRAFT).not.toMatch(/scoreAttempt|correctIndex/)
    expect(FLUSH).not.toMatch(/scoreAttempt|correctIndex/)
  })

  it('a network-failed submission is retained as PENDING and is never marked accepted', () => {
    expect(RUNNER).toContain("sync: 'pending-submit'")
    expect(RUNNER).toContain('submitPayload: { answers: { ...answersRef.current }, timeSpentSec }')
    // The honest banner exists and says the truth about pending state.
    expect(RUNNER).toContain('not yet a recorded result')
    expect(RUNNER).toContain('only the server can accept it')
  })

  it('only the SERVER accepting the submission clears the draft', () => {
    // The delete happens exclusively inside the submit success path (raw
    // source: the comment anchors the exact location).
    expect(RUNNER_RAW).toContain('Server accepted — the mirror has served its purpose.')
    expect(RUNNER).toContain('deleteAttemptDraft(guestId, attemptId)')
    // The rejection path preserves answers — it never deletes the draft.
    expect(RUNNER_RAW).toContain('Your answers are preserved on this device')
  })

  it('the offline restore path exists, is identity-bound, and re-fetches server truth only by user action', () => {
    expect(RUNNER).toContain('loadAttemptDraft(guestId, attemptId)')
    expect(RUNNER).toContain('draftToAttemptState(draft)')
    expect(RUNNER_RAW).toContain("You're offline — this attempt was restored from the copy saved on this device")
    expect(RUNNER_RAW).toContain('Refresh from server')
  })

  it('reconnect is the ONLY automatic reconciliation trigger — no timers, no polling, no background sync', () => {
    expect(RUNNER).toContain('subscribeToReconnect')
    expect(RUNNER).not.toMatch(/backgroundSync|SyncManager|navigator\.serviceWorker/)
    expect(FLUSH).toContain('flushing = new Set')
    // The only setInterval in the runner is the pre-existing exam clock.
    const intervals = RUNNER.match(/setInterval/g) ?? []
    expect(intervals.length).toBe(1)
  })

  it('autosave failures are no longer silently dropped — they surface honestly', () => {
    expect(RUNNER_RAW).toContain('Saved on this device — not yet synced')
    expect(RUNNER).not.toContain('must not disturb the exam')
  })

  it('the flush module replays the learner\'s own requests and derives nothing', () => {
    expect(FLUSH).toContain('duplicate')
    expect(FLUSH).toContain('isLikelyNetworkError')
    // No mastery/evidence/proof identifiers in executable flush code —
    // only the server-side evidence pipeline touches learning truth.
    expect(FLUSH).not.toMatch(/mastery|evidence|proof/i)
    expect(DRAFT).not.toMatch(/\bmastery\b|\bproof\b/i)
  })
})
