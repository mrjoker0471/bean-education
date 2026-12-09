import { z } from 'zod'
import {
  RESEARCH_ACTIVITY_WINDOW_WEEKS,
  RESEARCH_MAX_AREAS_IN_VIEW,
  RESEARCH_MIN_COHORT_LEARNERS,
  RESEARCH_QUESTION_IDS,
} from './constants'

// ─── Aggregate-only DTO contracts ─────────────────────────────────────────────
// The structural privacy guarantee: NO schema below can represent a per-learner
// row, identifier or state. Every field is a count, a distribution, a label
// snapshot from the curriculum catalogue, or a fixed methodology disclosure.
// Tests pin this file's shapes AND grep its source for identity-bearing fields.

export const RESEARCH_DOMAIN = {
  EXAM: 'EXAM',
  ACADEMIC: 'ACADEMIC',
} as const
export type ResearchDomain = (typeof RESEARCH_DOMAIN)[keyof typeof RESEARCH_DOMAIN]

/** The learner's own consent state (purpose-specific; mirrors the TIS/II shape). */
export const researchConsentStateSchema = z.object({
  purpose: z.string().min(1),
  granted: z.boolean(),
  grantedAt: z.string().nullable(),
  withdrawnAt: z.string().nullable(),
}).strict()
export type ResearchConsentState = z.infer<typeof researchConsentStateSchema>

export const researchConsentPostSchema = z.object({ grant: z.boolean() }).strict()

/** One aggregate row per curriculum area (exam category / academic course) — counts only. */
export const researchAreaRowSchema = z.object({
  domain: z.enum([RESEARCH_DOMAIN.EXAM, RESEARCH_DOMAIN.ACADEMIC]),
  areaRef: z.string().min(1), // catalogue reference (exam slug / course slug) — content, never a learner id
  label: z.string().min(1), // catalogue display snapshot
  groupName: z.string().min(1), // exam category name / academic semester-free grouping label
  learnersWithEvidence: z.number().int().nonnegative(), // cohort size — only present when the row is published
  rows: z.number().int().nonnegative(), // mastery rows behind the aggregate (topics × learners, summed)
  stateCounts: z.object({
    learning: z.number().int().nonnegative(),
    developing: z.number().int().nonnegative(),
    strong: z.number().int().nonnegative(),
    needsRevision: z.number().int().nonnegative(),
    insufficientEvidence: z.number().int().nonnegative(),
  }).strict(),
}).strict()
export type ResearchAreaRow = z.infer<typeof researchAreaRowSchema>

/** Domain-level distribution block (RQ2 / the coverage block of RQ3). */
export const researchDomainDistributionSchema = z.object({
  domain: z.enum([RESEARCH_DOMAIN.EXAM, RESEARCH_DOMAIN.ACADEMIC]),
  published: z.boolean(), // structurally false below the cohort minimum
  learnersWithEvidence: z.number().int().nonnegative(),
  rows: z.number().int().nonnegative(),
  stateCounts: z.object({
    learning: z.number().int().nonnegative(),
    developing: z.number().int().nonnegative(),
    strong: z.number().int().nonnegative(),
    needsRevision: z.number().int().nonnegative(),
    insufficientEvidence: z.number().int().nonnegative(),
  }).strict(),
  weightedAccuracyPct: z.number().int().min(0).max(100).nullable(),
}).strict()
export type ResearchDomainDistribution = z.infer<typeof researchDomainDistributionSchema>

/** Weekly activity point (RQ3) — counts only; small cohorts disclose suppression, never values. */
export const researchWeekPointSchema = z.object({
  weekKey: z.string().regex(/^\d{4}-W\d{2}$/),
  weekStart: z.string().min(10), // ISO date of the week start (Asia/Kolkata)
  weekEnd: z.string().min(10),
  published: z.boolean(), // structurally false below the cohort minimum
  learnersWithActivity: z.number().int().nonnegative(), // 0 when not published
  activityRows: z.number().int().nonnegative(), // mastery rows whose evidence anchor fell in the week
}).strict()
export type ResearchWeekPoint = z.infer<typeof researchWeekPointSchema>

export const researchQuestionIdSchema = z.enum([
  RESEARCH_QUESTION_IDS.EVIDENCE_SUFFICIENCY_BY_AREA,
  RESEARCH_QUESTION_IDS.MASTERY_STATE_DISTRIBUTION,
  RESEARCH_QUESTION_IDS.COVERAGE_CHANGE_12W,
])

export const researchInsightsQuerySchema = z
  .object({ questionId: researchQuestionIdSchema })
  .strict() // NO arbitrary parameters — any extra query key is rejected

export const researchInsightsPayloadSchema = z
  .object({
    question: z.object({
      id: researchQuestionIdSchema,
      title: z.string().min(1),
      question: z.string().min(1),
      populationDefinition: z.string().min(1),
      observationWindow: z.string().min(1),
      missingEvidenceTreatment: z.string().min(1),
      limitations: z.array(z.string().min(1)).min(1),
    }).strict(),
    population: z.object({
      consentQualifiedLearners: z.number().int().nonnegative(),
      learnersWithEvidence: z.number().int().nonnegative(),
      cohortMinimum: z.number().int().positive(),
      published: z.boolean(), // structurally false below the cohort minimum — whole-question suppression
    }).strict(),
    // Exactly ONE of the three shapes below is populated per question id; the
    // others are empty arrays. The schema keeps one payload contract so the
    // aggregate-only gate is a single parse.
    areaRows: z.array(researchAreaRowSchema).max(RESEARCH_MAX_AREAS_IN_VIEW),
    domainDistributions: z.array(researchDomainDistributionSchema),
    weekPoints: z.array(researchWeekPointSchema).max(RESEARCH_ACTIVITY_WINDOW_WEEKS),
    coverageNow: z.array(researchDomainDistributionSchema),
    suppression: z.object({
      suppressedAreaRows: z.number().int().nonnegative(),
      suppressedWeekPoints: z.number().int().nonnegative(),
      suppressedDomainRows: z.number().int().nonnegative(),
      unresolvedEvidenceRows: z.number().int().nonnegative(), // mastery rows whose curriculum reference no longer resolves
      areaRowsOmitted: z.number().int().nonnegative(), // qualifying rows beyond the bounded view cap
    }).strict(),
    provenance: z.object({
      dataSources: z.array(z.string().min(1)).min(1),
      masterySemantics: z.object({
        minEvidenceQuestions: z.number().int().positive(),
        strongThreshold: z.number().int().positive(),
        developingThreshold: z.number().int().positive(),
      }).strict(),
      schemaVersion: z.number().int().positive(),
      algorithmVersion: z.number().int().positive(),
    }).strict(),
    semantics: z.record(z.string(), z.string()),
    window: z
      .object({
        kind: z.enum(['NONE', 'FIXED_12W']),
        weeks: z.number().int().positive(),
        start: z.string().min(10),
        end: z.string().min(10),
      })
      .strict()
      .nullable(),
    computedAt: z.string(),
  })
  .strict() // nothing undisclosed can ride along — a new field is a schema change plus a test
export type ResearchInsightsPayload = z.infer<typeof researchInsightsPayloadSchema>

/** Fixed research-question catalogue entry (methodology only — no data). */
export const researchQuestionCatalogueSchema = z.object({
  id: researchQuestionIdSchema,
  title: z.string().min(1),
  question: z.string().min(1),
  populationDefinition: z.string().min(1),
  observationWindow: z.string().min(1),
  missingEvidenceTreatment: z.string().min(1),
  limitations: z.array(z.string().min(1)).min(1),
}).strict()
export type ResearchQuestionCatalogueEntry = z.infer<typeof researchQuestionCatalogueSchema>

export const researchQuestionsPayloadSchema = z.object({
  questions: z.array(researchQuestionCatalogueSchema),
  cohortMinimum: z.number().int().positive(),
  schemaVersion: z.number().int().positive(),
  algorithmVersion: z.number().int().positive(),
  semantics: z.record(z.string(), z.string()),
}).strict()
export type ResearchQuestionsPayload = z.infer<typeof researchQuestionsPayloadSchema>
