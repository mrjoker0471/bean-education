import { describe, it, expect } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// ─── Coordinated AI Education Workforce 1 — accessibility + honesty UI pins ────
// Source-level accessibility and honesty pins for the workforce UI section
// (the ERI-1 UI-pin pattern): semantic landmarks, live regions, keyboard
// focus, 44px touch targets, honest terminal states, no per-learner identity
// rendering, no surveillance or mastery-score vocabulary, and the verbatim
// semantics disclosures.

const REPO = process.cwd()
const read = (p: string) => readFileSync(join(REPO, p), 'utf8')
const s = read('src/components/bean/learning/workforce-study-review.tsx')

describe('CAEW-1 UI accessibility + honesty', () => {
  it('A1: the section is a labelled landmark with a live region for async outcomes', () => {
    expect(s).toContain('<section aria-labelledby="workforce-heading"')
    expect(s).toContain('aria-live="polite"')
    expect(s).toContain('id="workforce-heading"')
  })

  it('A2: interactive targets meet the 44px minimum', () => {
    expect(s).toContain('min-h-[44px]')
  })

  it('A3: honest terminal states render as text, never colour alone', () => {
    expect(s).toContain('Review ready')
    expect(s).toContain('Not enough evidence yet')
    expect(s).toContain('Review unavailable')
    expect(s).toContain('Could not open the review')
    expect(s).toContain('Nothing was changed')
  })

  it('A4: the role=alert error state exists for screen readers', () => {
    expect(s).toContain('role="alert"')
  })

  it('A5: recommendations show cited evidence and confidence as evidence support (not ability)', () => {
    expect(s).toContain('Cited evidence topics')
    expect(s).toContain('support from your evidence')
    expect(s).not.toMatch(/you are (strong|weak|good|bad)/i)
    expect(s).not.toMatch(/predicted (grade|score|ability)/i)
  })

  it('A6: the abstention state explains honestly (never folded into a fake success)', () => {
    expect(s).toContain('Not enough evidence to convene a useful conference yet')
    expect(s).toContain('answer some verified questions first. Nothing is claimed about your ability.')
  })

  it('A7: the verbatim semantics disclosures render in the UI', () => {
    for (const key of ['modelAssistance', 'evidenceSource', 'humanDecision', 'boundedDelegation']) {
      expect(s).toContain(`semanticsNotes.${key}`)
    }
    expect(s).toContain('How this conference works')
  })

  it('A8: the history list is keyboard-operable with visible focus', () => {
    expect(s).toContain('focus-visible:outline')
    expect(s).toContain('type="button"')
  })

  it('A9: no surveillance vocabulary anywhere in the UI copy', () => {
    for (const word of ['surveil', 'monitor you', 'track you', 'profile you', 'watch you']) {
      expect(s.toLowerCase()).not.toContain(word)
    }
  })

  it('A10: skeletons exist for the loading states (no layout jumps, honest async)', () => {
    expect(s).toContain('<Skeleton')
    expect(s).toContain('Convening the conference')
  })
})
