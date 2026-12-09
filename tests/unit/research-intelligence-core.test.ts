import { describe, it, expect } from 'bun:test'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// ─── Education Research Intelligence 1 — core pins ────────────────────────────
// Purpose separation, the closed catalogue, the aggregate-only DTO contract and
// the window math. These pins hold even without a database: the research layer
// cannot widen its own purpose or grow an arbitrary-query surface silently.

const here = dirname(fileURLToPath(import.meta.url))
const readSrc = (rel: string) => readFileSync(resolve(here, '..', '..', rel), 'utf8')
/** Strip // line comments so documentation text cannot trip source pins. */
const readCode = (rel: string) =>
  readSrc(rel)
    .split('\n')
    .map(line => (line.includes('//') ? line.slice(0, line.indexOf('//')) : line))
    .join('\n')

import {
  RESEARCH_CONSENT_PURPOSE,
  RESEARCH_MIN_COHORT_LEARNERS,
  RESEARCH_MAX_AREAS_IN_VIEW,
  RESEARCH_MAX_MASTERY_ROWS,
  RESEARCH_ACTIVITY_WINDOW_WEEKS,
  RESEARCH_SCHEMA_VERSION,
  RESEARCH_ALGORITHM_VERSION,
  RESEARCH_QUESTIONS,
  RESEARCH_QUESTION_IDS,
  RESEARCH_SEMANTICS_NOTES,
  RESEARCH_MIN_EVIDENCE_QUESTIONS,
} from '../../src/lib/research-intelligence/constants'
import { MIN_EVIDENCE_QUESTIONS, STRONG_THRESHOLD, DEVELOPING_THRESHOLD } from '../../src/lib/learning/mastery-semantics'
import { TIS_CONSENT_PURPOSE } from '../../src/lib/teacher-intelligence/constants'
import { II_CONSENT_PURPOSE } from '../../src/lib/institution-intelligence/constants'
import { CI_CONSENT_PURPOSE } from '../../src/lib/ci/constants'
import {
  researchInsightsPayloadSchema,
  researchInsightsQuerySchema,
  researchQuestionsPayloadSchema,
  RESEARCH_DOMAIN,
} from '../../src/lib/research-intelligence/dto'
import { _researchWindowInternals } from '../../src/lib/research-intelligence/service'

describe('ERI-1 consent purpose separation', () => {
  it('the research purpose is its own exact string, distinct from every other purpose', () => {
    expect(RESEARCH_CONSENT_PURPOSE).toBe('RESEARCH_LEARNING_EVIDENCE_SHARE')
    expect(RESEARCH_CONSENT_PURPOSE).not.toBe(TIS_CONSENT_PURPOSE)
    expect(RESEARCH_CONSENT_PURPOSE).not.toBe(II_CONSENT_PURPOSE)
    expect(RESEARCH_CONSENT_PURPOSE).not.toBe(CI_CONSENT_PURPOSE)
  })

  it('the consent semantics note names the other purposes and renounces them verbatim', () => {
    expect(RESEARCH_SEMANTICS_NOTES.consentNote).toContain('CLASSROOM_LEARNING_EVIDENCE_SHARE')
    expect(RESEARCH_SEMANTICS_NOTES.consentNote).toContain('INSTITUTION_LEARNING_EVIDENCE_SHARE')
    expect(RESEARCH_SEMANTICS_NOTES.consentNote).toContain('never imply research consent')
    expect(RESEARCH_SEMANTICS_NOTES.consentNote).toContain('Withdrawal excludes the learner from the next eligible computation')
  })

  it('the research service never consults another purpose: only the exact research string is filtered', () => {
    const serviceSrc = readSrc('src/lib/research-intelligence/service.ts')
    expect(serviceSrc).toContain('purpose: RESEARCH_CONSENT_PURPOSE, granted: true, withdrawnAt: null')
    expect(serviceSrc).not.toContain('TIS_CONSENT_PURPOSE')
    expect(serviceSrc).not.toContain('II_CONSENT_PURPOSE')
    expect(serviceSrc).not.toContain('CLASSROOM_INTELLIGENCE_TEACHER')
    expect(serviceSrc).not.toContain('INSTITUTION_LEARNING_EVIDENCE_SHARE')
    expect(serviceSrc).not.toContain('CLASSROOM_LEARNING_EVIDENCE_SHARE')
  })

  it('the research layer never joins by guestId and never imports an LLM (code, comments excluded)', () => {
    const serviceSrc = readCode('src/lib/research-intelligence/service.ts')
    expect(serviceSrc).not.toContain('guestId')
    expect(serviceSrc).not.toContain('z-ai-web-dev-sdk')
    const dtoSrc = readCode('src/lib/research-intelligence/dto.ts')
    expect(dtoSrc).not.toContain('studentId')
    expect(dtoSrc).not.toContain('guestId')
    expect(dtoSrc).not.toContain('learnerRef')
    expect(dtoSrc).not.toContain('contentHash')
    expect(dtoSrc).not.toContain('tokenHash')
  })
})

describe('ERI-1 research floor and bounds', () => {
  it('raises the research floor above the product floor (5 > 3) and pins the evidence base', () => {
    expect(RESEARCH_MIN_COHORT_LEARNERS).toBe(5)
    expect(RESEARCH_MIN_COHORT_LEARNERS).toBeGreaterThan(3)
    expect(RESEARCH_MIN_EVIDENCE_QUESTIONS).toBe(MIN_EVIDENCE_QUESTIONS)
    expect(MIN_EVIDENCE_QUESTIONS).toBe(5)
    expect(STRONG_THRESHOLD).toBe(80)
    expect(DEVELOPING_THRESHOLD).toBe(60)
  })

  it('bounds every read and view', () => {
    expect(RESEARCH_MAX_AREAS_IN_VIEW).toBe(40)
    expect(RESEARCH_MAX_MASTERY_ROWS).toBe(5000)
    expect(RESEARCH_ACTIVITY_WINDOW_WEEKS).toBe(12)
  })

  it('pins schema and algorithm versions', () => {
    expect(RESEARCH_SCHEMA_VERSION).toBe(1)
    expect(RESEARCH_ALGORITHM_VERSION).toBe(1)
  })
})

describe('ERI-1 closed question catalogue', () => {
  it('contains exactly the three reviewed questions — no more, no fewer', () => {
    expect(RESEARCH_QUESTIONS.length).toBe(3)
    expect(RESEARCH_QUESTIONS.map(q => q.id)).toEqual([
      RESEARCH_QUESTION_IDS.EVIDENCE_SUFFICIENCY_BY_AREA,
      RESEARCH_QUESTION_IDS.MASTERY_STATE_DISTRIBUTION,
      RESEARCH_QUESTION_IDS.COVERAGE_CHANGE_12W,
    ])
  })

  it('every question carries population, window, missing-evidence treatment and limitations', () => {
    for (const q of RESEARCH_QUESTIONS) {
      expect(q.populationDefinition.length).toBeGreaterThan(20)
      expect(q.observationWindow.length).toBeGreaterThan(10)
      expect(q.missingEvidenceTreatment).toMatch(/insufficient/i)
      expect(q.limitations.length).toBeGreaterThanOrEqual(3)
    }
  })

  it('RQ1 keeps areas evidence-bearing only and discloses overlap honestly', () => {
    const rq1 = RESEARCH_QUESTIONS[0]
    expect(rq1.limitations.join(' ')).toContain('evidence-bearing only')
    expect(rq1.limitations.join(' ')).toContain('not additive')
  })

  it('RQ3 honestly discloses that historical coverage deltas are not reconstructable', () => {
    const rq3 = RESEARCH_QUESTIONS[2]
    expect(rq3.limitations.join(' ')).toContain('deliberately does not keep')
    expect(rq3.limitations.join(' ')).toContain('never a retroactive delta')
  })
})

describe('ERI-1 aggregate-only DTO contract', () => {
  const validPopulation = {
    consentQualifiedLearners: 9,
    learnersWithEvidence: 9,
    cohortMinimum: RESEARCH_MIN_COHORT_LEARNERS,
    published: true,
  }
  const validPayload = {
    question: {
      id: RESEARCH_QUESTION_IDS.MASTERY_STATE_DISTRIBUTION,
      title: 'Aggregate mastery-state distribution',
      question: 'How are demonstrated mastery states distributed across the consented population, per learning domain?',
      populationDefinition: 'Signed-in learners who granted the research purpose.',
      observationWindow: 'Current state at computation time (no historical window).',
      missingEvidenceTreatment: 'INSUFFICIENT_EVIDENCE is a first-class state.',
      limitations: ['Counts below the cohort minimum are suppressed.'],
    },
    population: validPopulation,
    areaRows: [],
    domainDistributions: [
      {
        domain: RESEARCH_DOMAIN.EXAM,
        published: true,
        learnersWithEvidence: 9,
        rows: 30,
        stateCounts: { learning: 4, developing: 8, strong: 12, needsRevision: 2, insufficientEvidence: 4 },
        weightedAccuracyPct: 71,
      },
    ],
    weekPoints: [],
    coverageNow: [],
    suppression: {
      suppressedAreaRows: 0,
      suppressedWeekPoints: 0,
      suppressedDomainRows: 0,
      unresolvedEvidenceRows: 0,
      areaRowsOmitted: 0,
    },
    provenance: {
      dataSources: ['TopicMastery'],
      masterySemantics: { minEvidenceQuestions: 5, strongThreshold: 80, developingThreshold: 60 },
      schemaVersion: 1,
      algorithmVersion: 1,
    },
    semantics: { consentNote: 'note' },
    window: null,
    computedAt: '2026-12-09T00:00:00.000Z',
  }

  it('accepts a well-formed aggregate payload', () => {
    const parsed = researchInsightsPayloadSchema.safeParse(validPayload)
    expect(parsed.success).toBe(true)
  })

  it('is .strict(): a per-learner field (studentId) anywhere is rejected', () => {
    const infiltrated = {
      ...validPayload,
      domainDistributions: [
        {
          ...validPayload.domainDistributions[0],
          studentId: 'student-1', // a per-learner row must be structurally impossible
        },
      ],
    }
    const parsed = researchInsightsPayloadSchema.safeParse(infiltrated)
    expect(parsed.success).toBe(false)
  })

  it('is .strict(): any undisclosed extra top-level field is rejected', () => {
    const parsed = researchInsightsPayloadSchema.safeParse({ ...validPayload, secretExport: 'rows' })
    expect(parsed.success).toBe(false)
  })

  it('the insights query schema is .strict(): extra query parameters are rejected', () => {
    expect(researchInsightsQuerySchema.safeParse({ questionId: RESEARCH_QUESTION_IDS.MASTERY_STATE_DISTRIBUTION }).success).toBe(true)
    expect(
      researchInsightsQuerySchema.safeParse({
        questionId: RESEARCH_QUESTION_IDS.MASTERY_STATE_DISTRIBUTION,
        studentId: 'someone',
        from: '2026-01-01',
        to: '2026-12-31',
      }).success,
    ).toBe(false)
    expect(researchInsightsQuerySchema.safeParse({ questionId: 'RQ99_ARBITRARY' }).success).toBe(false)
    expect(researchInsightsQuerySchema.safeParse({}).success).toBe(false)
  })

  it('the questions payload carries the closed catalogue and the floor', () => {
    const payload = {
      questions: RESEARCH_QUESTIONS.map(q => ({ ...q, limitations: [...q.limitations] })),
      cohortMinimum: RESEARCH_MIN_COHORT_LEARNERS,
      schemaVersion: RESEARCH_SCHEMA_VERSION,
      algorithmVersion: RESEARCH_ALGORITHM_VERSION,
      semantics: { ...RESEARCH_SEMANTICS_NOTES },
    }
    const parsed = researchQuestionsPayloadSchema.safeParse(payload)
    expect(parsed.success).toBe(true)
  })
})

describe('ERI-1 window math (RQ3)', () => {
  const { mondayOfWeekKolkata, weekKeyOf, isoDateOf, PRODUCT_TIMEZONE_OFFSET_MINUTES } = _researchWindowInternals

  it('uses the Asia/Kolkata offset (+5:30) with no DST', () => {
    expect(PRODUCT_TIMEZONE_OFFSET_MINUTES).toBe(330)
  })

  it('maps a mid-week instant to the Monday of its product-time week', () => {
    // 2026-12-09 is a Wednesday; Monday of that week (Kolkata) is 2026-12-07 00:00 IST = 2026-12-06T18:30:00Z.
    const now = new Date('2026-12-09T10:00:00.000Z') // 15:30 IST Wednesday
    const monday = mondayOfWeekKolkata(now)
    expect(isoDateOf(monday)).toBe('2026-12-07')
    // The Monday instant in UTC is 2026-12-06T18:30:00Z.
    expect(monday.toISOString()).toBe('2026-12-06T18:30:00.000Z')
  })

  it('a late-Sunday IST instant belongs to the Sunday-of-the-same-ISO-week window (Monday-boundary in IST)', () => {
    // 2026-12-13T16:00:00Z = 21:30 IST Sunday → still the week starting 2026-12-07.
    const now = new Date('2026-12-13T16:00:00.000Z')
    expect(isoDateOf(mondayOfWeekKolkata(now))).toBe('2026-12-07')
  })

  it('produces a stable week label of the required shape', () => {
    const key = weekKeyOf(new Date('2026-12-06T18:30:00.000Z'))
    expect(key).toMatch(/^\d{4}-W\d{2}$/)
  })

  it('window boundaries: 12 weeks ending at the Monday of the current week', () => {
    const now = new Date('2026-12-09T10:00:00.000Z')
    const endMonday = mondayOfWeekKolkata(now)
    const startMonday = new Date(endMonday.getTime() - RESEARCH_ACTIVITY_WINDOW_WEEKS * 7 * 86_400_000)
    expect(isoDateOf(endMonday)).toBe('2026-12-07')
    expect(isoDateOf(startMonday)).toBe('2026-09-14')
  })
})
