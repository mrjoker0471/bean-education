import { describe, expect, test, mock } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// ─── Proofs of mastery — UI accessibility proofs (PROOF-OF-MASTERY-AND-ABILITY-1) ──
// Two layers, following the repository's established patterns:
//   1. renderToStaticMarkup component tests: the mounted section renders its
//      honest loading shell, the domain group with aria-pressed buttons and
//      the accessible section/labelling structure.
//   2. Source-level pins: the polite live region, ≥44px touch targets, the
//      bounded scroll area, consent-gated sharing wording, honest empty
//      states, the verbatim semantics disclosure and the no-degraded-mode /
//      no-internal-language rule cannot regress.

const REPO = join(import.meta.dir, '..', '..')

// ProofsSection fetches via api.learningProofs in an effect —
// renderToStaticMarkup never runs effects, so no fetch occurs and the
// initial loading state renders.
mock.module('@/lib/store', () => ({
  useAppStore: (selector: (s: Record<string, unknown>) => unknown) =>
    selector({ guestId: 'g-ui-proof-fixture', navigate: () => undefined }),
}))

const { ProofsSection } = await import('../../src/components/bean/learning/learning-proofs')

describe('ProofsSection — mounted markup', () => {
  const html = renderToStaticMarkup(<ProofsSection guestId="g-ui-proof-fixture" />)

  test('renders an accessible section with an explicit name', () => {
    expect(html).toContain('aria-label="Proofs of mastery"')
    expect(html).toContain('Proofs of mastery')
  })

  test('exposes the domain selector as a named group of aria-pressed buttons', () => {
    expect(html).toContain('aria-label="Proof domain"')
    expect(html).toContain('aria-pressed="true"')
    expect(html).toContain('aria-pressed="false"')
    expect(html).toContain('Exam')
    expect(html).toContain('Academic')
  })

  test('renders the honest loading skeleton', () => {
    expect(html).toContain('animate-pulse')
    expect(html).toContain('data-slot="skeleton"')
  })

  test('announces politely for assistive tech', () => {
    expect(html).toContain('aria-live="polite"')
    expect(html).toContain('sr-only')
  })
})

describe('ProofsSection — source-level a11y and honesty pins', () => {
  const s = readFileSync(join(REPO, 'src/components/bean/learning/learning-proofs.tsx'), 'utf8')

  test('proof status renders readable labels — text always, never colour alone', () => {
    for (const label of ["label: 'Active'", "label: 'Revoked'", "label: 'Superseded'"]) {
      expect(s).toContain(label)
    }
  })

  test('the domain group and scope selector are labelled for assistive tech', () => {
    expect(s).toContain('aria-label="Proof domain"')
    expect(s).toContain('htmlFor="learning-proofs-scope"')
    expect(s).toContain('id="learning-proofs-scope"')
  })

  test('every interactive control keeps the ≥44px touch target', () => {
    const hits = s.match(/min-h-\[44px\]/g) ?? []
    expect(hits.length).toBeGreaterThanOrEqual(6)
  })

  test('the issued-proof list is bounded with a scrollable area', () => {
    expect(s).toContain('max-h-96')
    expect(s).toContain('overflow-y-auto')
  })

  test('sharing consent is explicit and revocable in the wording', () => {
    expect(s).toContain('Enable verification link')
    expect(s).toContain('Disable verification link')
    expect(s).toContain('private until you explicitly enable a verification link')
    expect(s).toContain('shown once')
    expect(s).toContain('never your attempts or answers')
  })

  test('honest empty states: nothing is claimed without evidence', () => {
    expect(s).toContain('Nothing meets the documented rule in this scope yet')
    expect(s).toContain('No proofs recorded in this scope yet')
    expect(s).toContain('at least 5 distinct answered questions at 80% accuracy')
  })

  test('superseded and revoked proofs state what happened', () => {
    expect(s).toContain('superseded by a newer proof of the same topic')
    expect(s).toContain('revoked')
  })

  test('the semantics disclosure renders the honesty doctrine verbatim', () => {
    expect(s).toContain('PROOF_SEMANTICS.eligibility')
    expect(s).toContain('PROOF_SEMANTICS.verification')
    expect(s).toContain('PROOF_SEMANTICS.privacy')
    expect(s).toContain('PROOF_SEMANTICS.honesty')
    expect(s).toContain('How proofs work')
  })

  test('no internal infrastructure, availability, degraded-mode or prediction language anywhere', () => {
    const lowered = s.toLowerCase()
    for (const banned of ['degraded', 'fallback mode', 'hardware', 'backend unavailable', 'llm model', 'model selection', 'gpu']) {
      expect(lowered).not.toContain(banned)
    }
  })

  test('the revocation flow confirms before destroying (two-step)', () => {
    expect(s).toContain('Confirm revoke')
    expect(s).toContain('setConfirmingRevokeId')
  })
})
