import { describe, expect, test, mock } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// ─── Study material mappings — UI accessibility proofs ────────────────────────
// (RIISHE-PERSONAL-LEARNING-INTELLIGENCE-1)
//
// Two layers, following the repository's established patterns:
//   1. renderToStaticMarkup component tests (no new dependencies): the mounted
//      hub section renders its honest loading shell, the domain group with
//      aria-pressed buttons and the accessible section/labelling structure.
//   2. Source-level pins (the list-filter CP-3 governance pattern): the status
//      truth-state labels, the polite live region, the search/filter
//      labelling, the honest stale and suggestion explanations, the bounded
//      scroll area, ≥44px touch targets, the two-step revoke confirm and the
//      no-degraded-mode rule cannot regress. The RIISHE workspace panel is
//      pinned for the document→curriculum contract as well.

const REPO = join(import.meta.dir, '..', '..')

// DocumentMappingsSection fetches via api.documentMappings in an effect —
// renderToStaticMarkup never runs effects, so no fetch occurs and the initial
// loading state renders. The app store is read for navigate (same mock pattern
// as the knowledge map / twin / proofs).
mock.module('@/lib/store', () => ({
  useAppStore: (selector: (s: Record<string, unknown>) => unknown) =>
    selector({ guestId: 'g-ui-mapping-fixture', navigate: () => undefined }),
}))

const { DocumentMappingsSection } = await import('../../src/components/bean/learning/document-mappings')
const { DocumentCurriculumPanel } = await import('../../src/components/bean/riishe-document-curriculum-panel')

describe('DocumentMappingsSection — mounted markup', () => {
  const html = renderToStaticMarkup(<DocumentMappingsSection guestId="g-ui-mapping-fixture" />)

  test('renders an accessible section with an explicit name', () => {
    expect(html).toContain('aria-label="Study material mappings"')
    expect(html).toContain('Study material mappings')
  })

  test('exposes the domain selector as a named group of aria-pressed buttons', () => {
    expect(html).toContain('aria-label="Mapping curriculum domain"')
    expect(html).toContain('aria-pressed="true"')
    expect(html).toContain('aria-pressed="false"')
    expect(html).toContain('Exam')
    expect(html).toContain('Academic')
  })

  test('renders the honest loading skeleton with a status role', () => {
    expect(html).toContain('role="status"')
  })

  test('announces politely for assistive tech', () => {
    expect(html).toContain('aria-live="polite"')
    expect(html).toContain('sr-only')
  })
})

describe('DocumentMappingsSection — source-level a11y and honesty pins', () => {
  const s = readFileSync(join(REPO, 'src/components/bean/learning/document-mappings.tsx'), 'utf8')

  test('all six truth states render readable labels — text always, never colour alone', () => {
    expect(s).toContain("label: 'Suggested — unverified'")
    expect(s).toContain("label: 'Confirmed by you'")
    expect(s).toContain("label: 'Curator verified'")
    expect(s).toContain("label: 'Rejected'")
    expect(s).toContain("label: 'Revoked'")
    expect(s).toContain("label: 'Stale — needs review'")
  })

  test('every truth state carries an honest explanation of WHY it exists', () => {
    expect(s).toContain('It becomes a mapping only after you confirm it or a curator verifies it')
    expect(s).toContain('A confirmation is not a curator verification')
    expect(s).toContain('verified this relationship and recorded their own name and time')
    expect(s).toContain('Its history is kept; nothing is silently re-suggested')
    expect(s).toContain('Its history is preserved')
    expect(s).toContain('Remap it with fresh evidence or revoke it')
  })

  test('stale mappings name the exact reason they went stale', () => {
    expect(s).toContain('The source document was deleted.')
    expect(s).toContain('The source document changed after the mapping was recorded.')
    expect(s).toContain('The mapped curriculum concept no longer resolves in the catalogue.')
    expect(s).toContain('The node now resolves to a different curriculum concept.')
  })

  test('status filters are an announced group of aria-pressed buttons with ≥44px touch targets', () => {
    expect(s).toContain('aria-label="Filter mappings by status"')
    expect(s).toContain('aria-pressed={filter === f.key}')
    expect(s).toContain('min-h-[44px]')
  })

  test('the search input and scope selector are labelled', () => {
    expect(s).toContain('htmlFor="learning-mappings-search"')
    expect(s).toContain('id="learning-mappings-search"')
    expect(s).toContain('htmlFor="learning-mappings-scope"')
    expect(s).toContain('id="learning-mappings-scope"')
  })

  test('the unmapped-concepts list is bounded with a scrollable overflow area', () => {
    expect(s).toContain('max-h-96')
    expect(s).toContain('overflow-y-auto')
    expect(s).toContain('[scrollbar-width:thin]')
  })

  test('revocation is a two-step confirm — never a single accidental click', () => {
    expect(s).toContain('Confirm revoke')
    expect(s).toContain('setConfirmingRevoke')
    expect(s).toContain('Keep it')
  })

  test('suggestions always carry the unverified provenance note', () => {
    expect(s).toContain('mapping.originNote && mapping.status === \'SUGGESTED\'')
  })

  test('the owner-create disclosure never claims verification or mastery', () => {
    expect(s).toContain('kept as your confirmation, never as a')
    expect(s).toContain('curator verification, and never as mastery evidence')
  })

  test('the computation disclosure renders the honest semantics verbatim', () => {
    expect(s).toContain('How document mappings work')
    expect(s).toContain('DOCUMENT_MAPPING_SEMANTICS.source')
    expect(s).toContain('DOCUMENT_MAPPING_SEMANTICS.states')
    expect(s).toContain('DOCUMENT_MAPPING_SEMANTICS.suggestionRule')
    expect(s).toContain('DOCUMENT_MAPPING_SEMANTICS.verificationRule')
    expect(s).toContain('DOCUMENT_MAPPING_SEMANTICS.stalenessRule')
    expect(s).toContain('DOCUMENT_MAPPING_SEMANTICS.masteryRule')
    expect(s).toContain('DOCUMENT_MAPPING_SEMANTICS.privacyRule')
  })

  test('honest empty states — no mappings and no materials are both explained', () => {
    expect(s).toContain('No mappings in this scope yet')
    expect(s).toContain('No analysed materials yet — upload and analyse a document in Riishe first')
    expect(s).toContain('No mapping matches the current search or filter.')
  })

  test('the banned-language scan — no degraded/fallback/infrastructure/prediction wording', () => {
    for (const banned of ['degraded', 'fallback', 'LLM', 'GPU', 'infrastructure', 'backend']) {
      expect(s.toLowerCase().includes(banned.toLowerCase())).toBe(false)
    }
  })
})

describe('DocumentCurriculumPanel — document→curriculum contract pins', () => {
  const s = readFileSync(join(REPO, 'src/components/bean/riishe-document-curriculum-panel.tsx'), 'utf8')

  test('renders an accessible named region', () => {
    expect(s).toContain('aria-label="Document curriculum mappings"')
  })

  test('the propose action states the suggestion contract explicitly', () => {
    expect(s).toContain('Propose curriculum links')
    expect(s).toContain('never auto-verified')
    expect(s).toContain('No confident curriculum matches were found for this material — nothing was suggested rather than guessing.')
  })

  test('suggestions need the analysis — the waiting state is honest', () => {
    expect(s).toContain('Suggestions need the analysis to finish first.')
  })

  test('document activity is explicitly not mastery evidence', () => {
    expect(s).toContain('never changes mastery')
  })

  test('stale mappings point to the hub where the honest concept picker lives', () => {
    expect(s).toContain('Review in the Learning hub')
    expect(s).toContain('the corrected concept picker')
  })

  test('past decisions are kept as history, visibly', () => {
    expect(s).toContain('Past decisions')
    expect(s).toContain('kept as history')
  })

  test('touch targets meet the 44px minimum everywhere', () => {
    const matches = s.match(/min-h-\[44px\]/g) ?? []
    expect(matches.length).toBeGreaterThanOrEqual(6)
  })
})
