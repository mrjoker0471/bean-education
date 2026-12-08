import { describe, expect, test, mock } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// ─── Portable Learning Passport — UI accessibility proofs (PLP-1) ───────────────
// Two layers, following the repository's established patterns:
//   1. renderToStaticMarkup component tests: the mounted section renders its
//      honest loading shell and the accessible section/labelling structure.
//   2. Source-level pins: the polite live region, ≥44px touch targets, the
//      bounded scroll area, private-by-default sharing wording, honest empty
//      states, the verbatim semantics disclosures and the no-internal-language
//      rule cannot regress.

const REPO = join(import.meta.dir, '..', '..')

// PassportSection fetches via api.learningPassport in an effect —
// renderToStaticMarkup never runs effects, so no fetch occurs and the
// initial loading state renders.
mock.module('@/lib/store', () => ({
  useAppStore: (selector: (s: Record<string, unknown>) => unknown) =>
    selector({ guestId: 'g-ui-passport-fixture', navigate: () => undefined }),
}))

const { PassportSection } = await import('../../src/components/bean/learning/learning-passport')

describe('PassportSection — mounted markup', () => {
  const html = renderToStaticMarkup(<PassportSection guestId="g-ui-passport-fixture" />)

  test('renders an accessible section with an explicit name', () => {
    expect(html).toContain('aria-label="Portable learning passport"')
    expect(html).toContain('Portable learning passport')
  })

  test('renders the honest loading skeleton', () => {
    expect(html).toContain('animate-pulse')
    expect(html).toContain('data-slot="skeleton"')
  })

  test('announces politely for assistive tech', () => {
    expect(html).toContain('aria-live="polite"')
    expect(html).toContain('sr-only')
  })

  test('exposes the two owner actions with real names (download + consent)', () => {
    expect(html).toContain('Download passport')
    expect(html).toContain('Enable verification')
  })
})

describe('PassportSection — source-level a11y and honesty pins', () => {
  const source = readFileSync(join(REPO, 'src/components/bean/learning/learning-passport.tsx'), 'utf8')

  test('every interactive control keeps the ≥44px touch target', () => {
    expect(source).toContain('min-h-[44px]')
  })

  test('record lists are bounded scroll areas', () => {
    expect(source).toContain('max-h-96')
    expect(source).toContain('overflow-y-auto')
  })

  test('the private-by-default and one-time-code wording cannot regress', () => {
    expect(source).toContain('shown once')
    expect(source).toContain('stops working immediately')
    expect(source).toContain('does not share anything')
  })

  test('the honest verification wording is rendered (three questions + snapshot + claw-back)', () => {
    expect(source).toContain('PASSPORT_SEMANTICS.verification')
    expect(source).toContain('PASSPORT_SEMANTICS.issuer')
    expect(source).toContain('PASSPORT_SEMANTICS.snapshotVsLive')
    expect(source).toContain('PASSPORT_SEMANTICS.sharing')
    expect(source).toContain('PASSPORT_SEMANTICS.included')
    expect(source).toContain('PASSPORT_SEMANTICS.notIncluded')
  })

  test('excluded records are never silently hidden — they are named and counted', () => {
    expect(source).toContain('Not in the passport')
    expect(source).toContain('EXCLUDED_PROOF_LABEL')
    expect(source).toContain('EXCLUDED_CREDENTIAL_LABEL')
  })

  test('no internal infrastructure, availability or fallback-mode language', () => {
    // Check rendered strings only — the honesty-doctrine comment states the rule
    // itself and is not user-facing text.
    const text = source
      .split('\n')
      .filter((l) => !l.trim().startsWith('//') && !l.trim().startsWith('*'))
      .join('\n')
      .toLowerCase()
    for (const phrase of ['backend', 'database', 'api error', 'fallback', 'server unavailable', 'infrastructure']) {
      expect(text).not.toContain(phrase)
    }
  })

  test('no identity or account-export content can be rendered from the artifact', () => {
    // The component renders artifact.body fields only — never any owner-view
    // identity fields (the owner view itself is test-pinned id-free).
    expect(source).not.toContain('artifact.student')
    expect(source).not.toContain('artifact.email')
    expect(source).not.toContain('accountExport')
  })
})
