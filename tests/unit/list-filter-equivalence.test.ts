/**
 * LIST-FILTER-EXPERIENCE-1 — result-set equivalence proofs for the two
 * client-side surfaces whose predicates were extracted for testability
 * (docs/LIST-FILTER-EXPERIENCE-1-AUDIT.md §5).
 *
 * Method: REFERENCE IMPLEMENTATIONS — the pre-migration inline logic, copied
 * verbatim from the baseline `a7948615` view code — are run against the SAME
 * representative fixtures as the extracted domain modules. Identical result
 * sets are required for every fixture (order included). The fixtures cover the
 * measured semantics: trim/lowercase, Unicode-aware partial `includes`, null
 * labels, blank-with-whitespace labels ("Unsorted" fallback), topics arrays,
 * subtopic-only matches, and documents whose TITLE matches but which carry no
 * matching topic (must be EXCLUDED — titles were never searched).
 */
import { describe, expect, test } from 'bun:test'

import { applyWorkspaceFilters, workspaceSubjectKey } from '../../src/lib/workspace-material-filter'
import { filterTopicDocuments } from '../../src/lib/topics-filter'
import type { MaterialListItemDTO } from '../../src/lib/types'
import type { RiisheTopicDocDTO } from '../../src/lib/types'

// ─── Reference implementations (verbatim from the pre-migration inline code) ──

function referenceWorkspaceFilter(
  materials: MaterialListItemDTO[] | null,
  search: string,
  subjectFilter: string | null,
): MaterialListItemDTO[] {
  let list = materials ?? []
  if (subjectFilter) {
    list = list.filter(m => (m.subjectLabel?.trim() || 'Unsorted') === subjectFilter)
  }
  const q = search.trim().toLowerCase()
  if (q) {
    list = list.filter(m =>
      [m.title, m.originalName, m.subjectLabel, m.topicLabel, m.examLabel, ...m.topics]
        .filter((v): v is string => typeof v === 'string')
        .some(v => v.toLowerCase().includes(q)),
    )
  }
  return list
}

function referenceTopicsFilter(documents: RiisheTopicDocDTO[], q: string): RiisheTopicDocDTO[] {
  return documents
    .map(doc => ({
      ...doc,
      topics: doc.topics.filter(t => {
        if (!q) return true
        if (t.name.toLowerCase().includes(q)) return true
        return t.subtopics.some(s => s.toLowerCase().includes(q))
      }),
    }))
    .filter(doc => doc.topics.length > 0 || (!q && true))
    .filter(doc => (q ? doc.topics.length > 0 : true))
}

// ─── Fixtures ────────────────────────────────────────────────────────────────

function material(partial: Partial<MaterialListItemDTO> & { id: string; title: string }): MaterialListItemDTO {
  return {
    originalName: 'original.pdf',
    mimeType: 'application/pdf',
    fileSize: 1024,
    pageCount: 3,
    status: 'READY',
    statusDetail: null,
    examLabel: null,
    subjectLabel: null,
    topicLabel: null,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
    topics: [],
    tests: [],
    ...partial,
  } as MaterialListItemDTO
}

const MATERIAL_FIXTURES: MaterialListItemDTO[] = [
  material({ id: 'm1', title: 'Physics Notes: Mechanics', subjectLabel: 'Physics', topicLabel: 'Kinematics', examLabel: 'JEE Main', topics: ['motion', 'Newton laws'] }),
  material({ id: 'm2', title: 'NEET Biology Volume 2', subjectLabel: ' Biology ', topicLabel: 'Genetics', topics: ['cells'] }),
  material({ id: 'm3', title: 'TNPSC Indian Polity', originalName: 'polity-unit-3.pdf', subjectLabel: null, topics: ['fundamental rights'] }),
  material({ id: 'm4', title: 'Chemistry — Organic', subjectLabel: 'Chemistry', examLabel: null, topicLabel: null, topics: [] }),
  material({ id: 'm5', title: 'भूगोल (Geography) सरसंधि', subjectLabel: 'भूगोल', topics: ['महासागर'] }),
  material({ id: 'm6', title: 'Unrelated Document', subjectLabel: 'History', topics: ['ancient rome'] }),
]

const TOPIC_FIXTURES: RiisheTopicDocDTO[] = [
  {
    documentId: 'd1',
    documentTitle: 'Physics Handbook',
    pageCount: 120,
    analysisState: 'COMPLETE',
    analysisPct: 100,
    summary: null,
    topics: [
      { name: 'Kinematics', subtopics: ['motion in one dimension', 'projectiles'], pages: [1, 2], origin: 'SOURCE_HEADING' },
      { name: 'Thermodynamics', subtopics: ['entropy'], pages: [40], origin: 'SOURCE_HEADING' },
    ],
    definitions: 2,
    formulas: 1,
    questionPatterns: [],
    updatedAt: '2026-12-01T00:00:00Z',
  },
  {
    documentId: 'd2',
    documentTitle: 'TNPSC Polity Guide',
    pageCount: 80,
    analysisState: 'PARTIAL',
    analysisPct: 55,
    summary: null,
    topics: [{ name: 'Fundamental Rights', subtopics: ['Article 21', 'वाक् स्वतंत्रता'], pages: [12], origin: 'AI_INFERRED' }],
    definitions: 0,
    formulas: 0,
    questionPatterns: ['preamble'],
    updatedAt: '2026-12-02T00:00:00Z',
  },
  {
    documentId: 'd3',
    documentTitle: 'Kinematics Masterclass',
    pageCount: 30,
    analysisState: 'COMPLETE',
    analysisPct: 100,
    summary: null,
    topics: [{ name: 'Optics', subtopics: ['lens formula'], pages: [5], origin: 'SOURCE_HEADING' }],
    definitions: 1,
    formulas: 2,
    questionPatterns: [],
    updatedAt: '2026-12-03T00:00:00Z',
  },
]

// ─── Workspace equivalence ───────────────────────────────────────────────────

describe('list-filter-experience-1 — workspace materials filter equivalence', () => {
  const QUERIES = ['', '   ', 'physics', 'PHYSICS', 'newton', 'polity-unit', 'jee', 'भूगोल', 'महासागर', 'volume', 'zzz-no-match']
  const SUBJECT_FILTERS: (string | null)[] = [null, 'Physics', 'Biology', 'Unsorted', 'भूगोल', 'Chemistry']

  test(`every (query × subject-filter) pair returns the identical result set, order included (${QUERIES.length}×${SUBJECT_FILTERS.length} cases)`, () => {
    for (const search of QUERIES) {
      for (const subjectFilter of SUBJECT_FILTERS) {
        const expected = referenceWorkspaceFilter(MATERIAL_FIXTURES, search, subjectFilter)
        const actual = applyWorkspaceFilters(MATERIAL_FIXTURES, { search, subjectFilter })
        expect(actual.map(m => m.id)).toEqual(expected.map(m => m.id))
      }
    }
  })

  test('null materials behave identically (empty list, no throw)', () => {
    expect(applyWorkspaceFilters(null, { search: 'physics', subjectFilter: null }).map(m => m.id)).toEqual([])
    expect(applyWorkspaceFilters(null, { search: '', subjectFilter: 'Physics' }).map(m => m.id)).toEqual([])
  })

  test('the "Unsorted" chip key matches the historical blank/whitespace fallback', () => {
    expect(workspaceSubjectKey(MATERIAL_FIXTURES[2])).toBe('Unsorted') // subjectLabel null
    expect(workspaceSubjectKey(MATERIAL_FIXTURES[1])).toBe('Biology') // ' Biology ' trims
  })

  test('documented semantic corner: Unicode case folding stays client-side toLowerCase (no ASCII folding mismatch)', () => {
    // 'İ' lowercases differently under Unicode vs ASCII rules; the extracted
    // module must behave exactly like the historical inline code — identical here.
    const m = material({ id: 'mx', title: 'İzmir Notes', topics: [] })
    expect(applyWorkspaceFilters([m], { search: 'i̇zmir', subjectFilter: null }).map(x => x.id)).toEqual(
      referenceWorkspaceFilter([m], 'i̇zmir', null).map(x => x.id),
    )
  })
})

// ─── Topics equivalence ──────────────────────────────────────────────────────

describe('list-filter-experience-1 — discovered-topics filter equivalence', () => {
  // NOTE: the view passes `q = query.trim().toLowerCase()` — queries here are
  // pre-trimmed per the extracted function's contract (trim behavior covered
  // by the dedicated empty/whitespace test below).
  const QUERIES = ['', 'kinematics', 'KINEMATICS', 'article 21', 'entropy', 'वाक् स्वतंत्रता', 'lens', 'zzz-no-match']

  test(`every query returns the identical result set, order included (${QUERIES.length} cases)`, () => {
    for (const q of QUERIES) {
      const expected = referenceTopicsFilter(TOPIC_FIXTURES, q)
      const actual = filterTopicDocuments({ documents: TOPIC_FIXTURES }, q)
      expect(actual.map(d => d.documentId)).toEqual(expected.map(d => d.documentId))
      for (let i = 0; i < expected.length; i++) {
        expect(actual[i].topics.map(t => t.name)).toEqual(expected[i].topics.map(t => t.name))
      }
    }
  })

  test('a document whose TITLE matches but which carries no matching topic is EXCLUDED (titles were never searched)', () => {
    // d3 is titled "Kinematics Masterclass" but its only topic is Optics/lens —
    // searching "kinematics" must NOT resurrect it via the title.
    const actual = filterTopicDocuments({ documents: TOPIC_FIXTURES }, 'kinematics')
    expect(actual.map(d => d.documentId)).toEqual(['d1'])
    expect(actual[0].topics.map(t => t.name)).toEqual(['Kinematics'])
  })

  test('a subtopic-only match keeps the document and narrows to the matching topic list', () => {
    const actual = filterTopicDocuments({ documents: TOPIC_FIXTURES }, 'article 21')
    expect(actual.map(d => d.documentId)).toEqual(['d2'])
    expect(actual[0].topics.map(t => t.name)).toEqual(['Fundamental Rights'])
  })

  test('empty/whitespace queries keep every document with its full topic list (historical no-q path)', () => {
    for (const rawQuery of ['', '   ']) {
      // the view computes `q = query.trim().toLowerCase()` BEFORE the filter —
      // a whitespace-only query arrives as '' (the extracted function's contract)
      const q = rawQuery.trim().toLowerCase()
      const actual = filterTopicDocuments({ documents: TOPIC_FIXTURES }, q)
      expect(actual.map(d => d.documentId)).toEqual(['d1', 'd2', 'd3'])
      expect(actual[0].topics.length).toBe(2)
    }
  })
})
