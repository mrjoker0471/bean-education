import { describe, it, expect } from 'bun:test'

// ─── RIISHE Personal Learning Intelligence — pure engine proofs ───────────────
// (RIISHE-PERSONAL-LEARNING-INTELLIGENCE-1)
//
// Every rule the mapping layer enforces, tested in isolation:
//   • the transition matrix — a suggestion can NEVER verify itself, an owner
//     assertion is never a curator verification, only the system may mark
//     STALE, and REJECTED/REVOKED/STALE rows are history,
//   • the deterministic staleness detector (document anchors before target
//     anchors, reason names the FIRST thing that changed),
//   • the live-pair activeKey (owner+document+target),
//   • the bounded evidence digest,
//   • the deterministic suggestion matcher (score floor, subtopic containment,
//     stable ordering, candidate cap),
//   • topic-depth-only node targets and evidence normalization.

import {
  canTransition,
  transitionRefusal,
  stalenessOf,
  STALE_REASON_COPY,
  liveActiveKey,
  evidenceTextDigest,
  EVIDENCE_DIGEST_MAX_CHARS,
  tokenizeLabel,
  scoreCandidate,
  rankCandidates,
  SUGGESTION_MIN_SCORE,
  MAX_CANDIDATES_PER_TOPIC,
  buildExamTopicNodeId,
  buildAcademicTopicNodeId,
  initialStatusFor,
  normalizeEvidencePages,
  clampNote,
  clampLocator,
  scopeKeyOfNodeId,
} from '@/lib/learning/document-mapping'
import { SUGGESTION_NOTE, SUGGESTION_PROVENANCE } from '@/lib/learning/document-mapping'
import { LIVE_MAPPING_STATUSES } from '@/lib/learning/document-mapping-dto'

const HEX = 'a'.repeat(64)

describe('transition matrix — a suggestion is never a verified mapping', () => {
  it('owner may confirm or reject a suggestion; owner may revoke live rows', () => {
    expect(canTransition('SUGGESTED', 'OWNER', 'OWNER_CONFIRMED')).toBe(true)
    expect(canTransition('SUGGESTED', 'OWNER', 'REJECTED')).toBe(true)
    expect(canTransition('SUGGESTED', 'OWNER', 'REVOKED')).toBe(true)
    expect(canTransition('OWNER_CONFIRMED', 'OWNER', 'REVOKED')).toBe(true)
    expect(canTransition('CURATOR_VERIFIED', 'OWNER', 'REVOKED')).toBe(true)
  })

  it('an owner assertion can never produce a curator verification', () => {
    expect(canTransition('SUGGESTED', 'OWNER', 'CURATOR_VERIFIED')).toBe(false)
    expect(canTransition('OWNER_CONFIRMED', 'OWNER', 'CURATOR_VERIFIED')).toBe(false)
    expect(transitionRefusal('SUGGESTED', 'OWNER', 'CURATOR_VERIFIED')).toContain('Only an authorized curator')
  })

  it('only the curator can verify, from suggestions and owner-confirmed rows', () => {
    expect(canTransition('SUGGESTED', 'CURATOR', 'CURATOR_VERIFIED')).toBe(true)
    expect(canTransition('OWNER_CONFIRMED', 'CURATOR', 'CURATOR_VERIFIED')).toBe(true)
    expect(canTransition('CURATOR_VERIFIED', 'CURATOR', 'CURATOR_VERIFIED')).toBe(false)
    expect(canTransition('REJECTED', 'CURATOR', 'CURATOR_VERIFIED')).toBe(false)
  })

  it('the system may only mark rows stale — never confirm, reject or revoke', () => {
    for (const to of ['OWNER_CONFIRMED', 'CURATOR_VERIFIED', 'REJECTED', 'REVOKED'] as const) {
      expect(canTransition('SUGGESTED', 'SYSTEM', to)).toBe(false)
      expect(transitionRefusal('SUGGESTED', 'SYSTEM', to)).toContain('human act')
    }
    for (const from of ['SUGGESTED', 'OWNER_CONFIRMED', 'CURATOR_VERIFIED'] as const) {
      expect(canTransition(from, 'SYSTEM', 'STALE')).toBe(false) // detection is not a transition — it is finalizeStaleness
    }
  })

  it('REJECTED / REVOKED / STALE are history — no resurrection or reinterpretation', () => {
    for (const from of ['REJECTED', 'REVOKED', 'STALE'] as const) {
      for (const to of ['SUGGESTED', 'OWNER_CONFIRMED', 'CURATOR_VERIFIED', 'REJECTED', 'REVOKED', 'STALE'] as const) {
        expect(canTransition(from, 'OWNER', to)).toBe(false)
        expect(canTransition(from, 'CURATOR', to)).toBe(false)
      }
      expect(transitionRefusal(from, 'OWNER', 'OWNER_CONFIRMED')).toContain('history')
    }
  })

  it('the three live statuses are exactly the ones the matrix treats as mutable', () => {
    expect(LIVE_MAPPING_STATUSES).toEqual(['SUGGESTED', 'OWNER_CONFIRMED', 'CURATOR_VERIFIED'])
  })

  it('owner-created mappings are born OWNER_CONFIRMED; suggestions are born SUGGESTED', () => {
    expect(initialStatusFor('OWNER')).toBe('OWNER_CONFIRMED')
    expect(initialStatusFor('RIISHE_SUGGESTION')).toBe('SUGGESTED')
  })
})

describe('staleness detection — deterministic, first-change-wins', () => {
  const base = {
    documentExists: true,
    documentContentHashNow: HEX,
    documentContentHashAtMapping: HEX,
    targetResolvedNow: true,
    targetRefIdNow: 'topic-1',
    targetRefIdAtMapping: 'topic-1',
  }

  it('a fresh mapping is never stale', () => {
    expect(stalenessOf(base)).toBeNull()
  })

  it('document deletion beats content change (first anchor wins)', () => {
    expect(stalenessOf({ ...base, documentExists: false, documentContentHashNow: null })).toBe('DOCUMENT_DELETED')
    expect(STALE_REASON_COPY.DOCUMENT_DELETED).toContain('deleted')
  })

  it('content change beats target change', () => {
    expect(stalenessOf({ ...base, documentContentHashNow: 'b'.repeat(64), targetRefIdNow: 'topic-2' })).toBe(
      'DOCUMENT_CONTENT_CHANGED',
    )
  })

  it('an unresolved target and a changed target are distinct reasons', () => {
    expect(stalenessOf({ ...base, targetResolvedNow: false, targetRefIdNow: null })).toBe('TARGET_UNRESOLVED')
    expect(stalenessOf({ ...base, targetRefIdNow: 'topic-9' })).toBe('TARGET_CHANGED')
  })

  it('every reason carries honest human-readable copy', () => {
    for (const reason of ['DOCUMENT_DELETED', 'DOCUMENT_CONTENT_CHANGED', 'TARGET_UNRESOLVED', 'TARGET_CHANGED'] as const) {
      expect(STALE_REASON_COPY[reason].length).toBeGreaterThan(10)
    }
  })
})

describe('live-pair uniqueness key', () => {
  it('binds owner + document + target', () => {
    expect(liveActiveKey('g-owner', 'doc1', 'exam:qa:main:physics:mechanics:t1')).toBe(
      'g-owner:doc1:exam:qa:main:physics:mechanics:t1',
    )
    expect(liveActiveKey('g-other', 'doc1', 'exam:qa:main:physics:mechanics:t1')).not.toBe(
      liveActiveKey('g-owner', 'doc1', 'exam:qa:main:physics:mechanics:t1'),
    )
  })
})

describe('evidence digest — bounded provenance, deterministic', () => {
  it('is a sha256 hex digest, stable across calls', () => {
    const a = evidenceTextDigest('Newton second law relates force and acceleration.')
    const b = evidenceTextDigest('Newton second law relates force and acceleration.')
    expect(a).toBe(b)
    expect(a).toMatch(/^[0-9a-f]{64}$/)
  })

  it('empty evidence digests to null honestly', () => {
    expect(evidenceTextDigest(null)).toBeNull()
    expect(evidenceTextDigest('   ')).toBeNull()
    expect(evidenceTextDigest('')).toBeNull()
  })

  it('digests only the bounded head of large excerpts', () => {
    const long = 'x'.repeat(EVIDENCE_DIGEST_MAX_CHARS + 5000)
    expect(evidenceTextDigest(long)).toBe(evidenceTextDigest('x'.repeat(EVIDENCE_DIGEST_MAX_CHARS)))
  })
})

describe('suggestion matcher — deterministic, honest floor, bounded', () => {
  it('tokenizes to lowercase word tokens', () => {
    expect(tokenizeLabel('Kinematics: Motion in One-Dimension!')).toEqual(['kinematics', 'motion', 'in', 'one', 'dimension'])
  })

  it('scores exact-ish matches above the floor and rejects guesses below it', () => {
    const doc = { name: 'Laws of Motion', subtopics: ['Inertia', 'Newton second law'] }
    expect(scoreCandidate(doc, 'Laws of Motion').score).toBe(1)
    expect(scoreCandidate(doc, 'Laws of Motion').matchedOn).toBe('topic-label')
    expect(scoreCandidate(doc, 'Thermodynamics').score).toBeLessThan(SUGGESTION_MIN_SCORE)
  })

  it('subtopic containment is a strong signal with its own matchedOn provenance', () => {
    const doc = { name: 'Mechanics overview', subtopics: ['Newton second law'] }
    const r = scoreCandidate(doc, 'Newton second law')
    expect(r.score).toBe(1)
    expect(r.matchedOn).toBe('subtopic')
  })

  it('ranks deterministically (score desc, label asc, refId asc) and caps candidates', () => {
    const catalogue = [
      { refId: 'c2', label: 'Laws of Motion', nodeId: 'exam:qa:main:physics:mechanics:lm' },
      { refId: 'c1', label: 'Laws of Motion', nodeId: 'exam:qa:main:physics:mechanics:lm2' },
      { refId: 'c3', label: 'Motion graphs', nodeId: 'exam:qa:main:physics:mechanics:mg' },
      { refId: 'c4', label: 'Laws of Motion (advanced)', nodeId: 'exam:qa:main:physics:mechanics:lma' },
      { refId: 'c5', label: 'Thermodynamics', nodeId: 'exam:qa:main:physics:mechanics:th' },
      { refId: 'c6', label: 'Laws of motion basics', nodeId: 'exam:qa:main:physics:mechanics:lmb' },
      { refId: 'c7', label: 'Laws of motion advanced II', nodeId: 'exam:qa:main:physics:mechanics:lma2' },
    ]
    const ranked = rankCandidates({ name: 'Laws of Motion' }, catalogue)
    expect(ranked.length).toBeLessThanOrEqual(MAX_CANDIDATES_PER_TOPIC)
    expect(ranked.every(r => r.score >= SUGGESTION_MIN_SCORE)).toBe(true)
    // Thermodynamics never survives the floor
    expect(ranked.some(r => r.label === 'Thermodynamics')).toBe(false)
    for (let i = 1; i < ranked.length; i++) {
      const prev = ranked[i - 1]
      const cur = ranked[i]
      expect(prev.score).toBeGreaterThanOrEqual(cur.score)
      if (prev.score === cur.score) expect(prev.label.localeCompare(cur.label)).toBeLessThanOrEqual(0)
    }
    // reruns are identical
    expect(rankCandidates({ name: 'Laws of Motion' }, catalogue)).toEqual(ranked)
  })

  it('the suggestion provenance is honest and travels with every created row', () => {
    expect(SUGGESTION_PROVENANCE).toBe('RIISHE_TOPIC_LABEL_MATCH')
    expect(SUGGESTION_NOTE).toContain('Unverified')
    expect(SUGGESTION_NOTE).toContain('only after you confirm it or a curator verifies it')
  })
})

describe('node targets — only topic-depth ids map', () => {
  it('exam topic-depth ids build; branch depths refuse', () => {
    expect(buildExamTopicNodeId({ exam: 'qa-exam', stage: 'main', subject: 'physics', unit: 'mechanics', topic: 'laws-of-motion' })).toBe(
      'exam:qa-exam:main:physics:mechanics:laws-of-motion',
    )
    expect(buildExamTopicNodeId({ exam: 'qa-exam', stage: 'main', subject: 'physics', unit: 'mechanics', topic: 'bad slug!' })).toBeNull()
    expect(scopeKeyOfNodeId('exam:qa-exam:main:physics:mechanics:laws-of-motion')).toBe('qa-exam')
    expect(scopeKeyOfNodeId('exam:qa-exam')).toBeNull()
  })

  it('academic topic-depth ids build with the id-chain grammar', () => {
    expect(
      buildAcademicTopicNodeId({ course: 'intro-cs', semester: '1', paper: 'pap-1', unit: 'unit-1', topic: 'top-1' }),
    ).toBe('academic:intro-cs:1:pap-1:unit-1:top-1')
    expect(buildAcademicTopicNodeId({ course: 'intro-cs', semester: 'x', paper: 'pap-1', unit: 'unit-1', topic: 'top-1' })).toBeNull()
    expect(scopeKeyOfNodeId('academic:intro-cs:1:pap-1:unit-1:top-1')).toBe('intro-cs')
  })
})

describe('input normalization', () => {
  it('evidence pages are 1-based integers, deduped, sorted, bounded', () => {
    expect(normalizeEvidencePages([5, 2, 2, 9])).toEqual([2, 5, 9])
    expect(normalizeEvidencePages([0, -1, 1.5, 'x' as unknown as number])).toBeNull()
    expect(normalizeEvidencePages(undefined)).toBeNull()
    const many = Array.from({ length: 60 }, (_, i) => i + 1)
    expect(normalizeEvidencePages(many)).toHaveLength(40)
  })

  it('notes and locators are clamped, whitespace-trimmed, null-safe', () => {
    expect(clampNote('  paper stack  ')).toBe('paper stack')
    expect(clampNote('   ')).toBeNull()
    expect(clampNote('y'.repeat(900))).toHaveLength(500)
    expect(clampLocator('  analysis-topic:t3  ')).toBe('analysis-topic:t3')
    expect(clampLocator(null)).toBeNull()
  })
})
