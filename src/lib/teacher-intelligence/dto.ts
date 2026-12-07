import { z } from 'zod'
import { MIN_COHORT_LEARNERS, TIS_RETEACH_STATUS, TIS_DOMAIN } from './constants'

// ─── Aggregate-only DTO contracts ─────────────────────────────────────────────
// The structural privacy guarantee: NO schema below can represent a per-learner
// row, identifier or state. Every field is a count, a distribution, a ratio or
// a label snapshot. Tests pin this file's shapes.

export const tisBandCountsSchema = z.object({
  learning: z.number().int().nonnegative(),
  developing: z.number().int().nonnegative(),
  strong: z.number().int().nonnegative(),
  needsRevision: z.number().int().nonnegative(),
  insufficientEvidence: z.number().int().nonnegative(),
})
export type TisBandCounts = z.infer<typeof tisBandCountsSchema>

export const tisTopicAggregateSchema = z.object({
  domain: z.enum([TIS_DOMAIN.EXAM, TIS_DOMAIN.ACADEMIC]),
  refId: z.string().min(1),
  label: z.string().min(1), // display snapshot from the evidence rows themselves
  learnersWithEvidence: z.number().int().nonnegative(),
  distinctEvidence: z.number().int().nonnegative(),
  correctDistinct: z.number().int().nonnegative(),
  weightedAccuracyPct: z.number().int().min(0).max(100).nullable(),
  bands: tisBandCountsSchema,
  verifiedBank: z.number().int().nonnegative().nullable(), // EXAM domain only — honest null for ACADEMIC in this slice
})
export type TisTopicAggregate = z.infer<typeof tisTopicAggregateSchema>

export const tisPrioritySchema = tisTopicAggregateSchema.extend({
  score: z.number().int().nonnegative(),
  reasons: z.array(z.string().min(1)).min(1),
})
export type TisPriority = z.infer<typeof tisPrioritySchema>

export const tisCoverageSchema = z.object({
  topicsWithEvidence: z.number().int().nonnegative(),
  topicsWithInsufficientEvidence: z.number().int().nonnegative(),
  topicsBanded: z.number().int().nonnegative(),
  totalDistinctEvidence: z.number().int().nonnegative(),
  weightedAccuracyPct: z.number().int().min(0).max(100).nullable(),
  bands: tisBandCountsSchema,
})
export type TisCoverage = z.infer<typeof tisCoverageSchema>

export const tisParticipationSchema = z.object({
  confirmed: z.number().int().nonnegative(),
  attended: z.number().int().nonnegative(),
  noShow: z.number().int().nonnegative(),
  cancelled: z.number().int().nonnegative(),
  attendanceMarked: z.number().int().nonnegative(),
})
export type TisParticipation = z.infer<typeof tisParticipationSchema>

export const tisActivitySchema = z.object({
  windowDays: z.number().int().positive(),
  activeLearnersInWindow: z.number().int().nonnegative(),
  submittedAttemptsInWindow: z.number().int().nonnegative(),
  submittedAttemptsTotal: z.number().int().nonnegative(),
})
export type TisActivity = z.infer<typeof tisActivitySchema>

export const tisSimulationScenarioSchema = z.object({
  scenarioId: z.string().min(1),
  scenarioVersion: z.number().int().positive(),
  title: z.string().min(1),
  runsCompleted: z.number().int().positive(),
  learnersInvolved: z.number().int().nonnegative(),
  tierCounts: z.object({
    MODEL: z.number().int().nonnegative(),
    ACCEPTABLE: z.number().int().nonnegative(),
    POOR: z.number().int().nonnegative(),
    SKIPPED: z.number().int().nonnegative(),
  }),
  decidedCount: z.number().int().nonnegative(),
  skippedCount: z.number().int().nonnegative(),
  alignments: z.array(
    z.object({
      domain: z.enum([TIS_DOMAIN.EXAM, TIS_DOMAIN.ACADEMIC]),
      nodeId: z.string().min(1),
      resolved: z.boolean(), // honest resolution — false when the node no longer resolves
      label: z.string().nullable(),
      linkHref: z.string().nullable(),
    }),
  ),
})
export type TisSimulationScenario = z.infer<typeof tisSimulationScenarioSchema>

export const tisSnapshotPointSchema = z.object({
  dayKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  computedAt: z.string(),
  weightedAccuracyPct: z.number().int().min(0).max(100).nullable(),
  topicsWithEvidence: z.number().int().nonnegative(),
  totalDistinctEvidence: z.number().int().nonnegative(),
  bands: tisBandCountsSchema,
})
export type TisSnapshotPoint = z.infer<typeof tisSnapshotPointSchema>

export const tisTrendSchema = z.object({
  trendAvailable: z.boolean(),
  note: z.string().min(1),
  points: z.array(tisSnapshotPointSchema).max(30),
})
export type TisTrend = z.infer<typeof tisTrendSchema>

export const tisPlanItemSchema = z.object({
  id: z.string().min(1),
  domain: z.enum([TIS_DOMAIN.EXAM, TIS_DOMAIN.ACADEMIC]),
  topicRefId: z.string().min(1),
  topicLabel: z.string().min(1),
  position: z.number().int().positive(),
  note: z.string().nullable(),
  status: z.enum([TIS_RETEACH_STATUS.PLANNED, TIS_RETEACH_STATUS.COMPLETED, TIS_RETEACH_STATUS.DISMISSED]),
  createdAt: z.string(),
  updatedAt: z.string(),
  completedAt: z.string().nullable(),
})
export type TisPlanItem = z.infer<typeof tisPlanItemSchema>

export const tisClassEvidencePayloadSchema = z.object({
  class: z.object({
    id: z.string(),
    title: z.string(),
    subject: z.string(),
    status: z.string(),
    startsAt: z.string(),
    audience: z.string().nullable(),
  }),
  cohort: z.object({
    rosterCount: z.number().int().nonnegative(),
    consentedLearners: z.number().int().nonnegative(),
    learnersWithEvidence: z.number().int().nonnegative(),
    cohortMinimum: z.number().int().positive(),
    topicDetailAllowed: z.boolean(), // structurally false until the cohort minimum is met
  }),
  coverage: tisCoverageSchema.nullable(), // null while topicDetailAllowed is false — counts-only mode
  topics: z.array(tisTopicAggregateSchema),
  priorities: z.array(tisPrioritySchema),
  participation: tisParticipationSchema,
  activity: tisActivitySchema,
  simulations: z.array(tisSimulationScenarioSchema),
  trend: tisTrendSchema,
  plan: z.object({
    items: z.array(tisPlanItemSchema),
    maxItems: z.number().int().positive(),
  }),
  semantics: z.record(z.string(), z.string()),
  generatedAt: z.string(),
})
export type TisClassEvidencePayload = z.infer<typeof tisClassEvidencePayloadSchema>

export const tisConsentStateSchema = z.object({
  purpose: z.string(),
  granted: z.boolean(),
  grantedAt: z.string().nullable(),
  withdrawnAt: z.string().nullable(),
})
export type TisConsentState = z.infer<typeof tisConsentStateSchema>

/** Body schemas for the mutating routes (zod at the boundary — no client-trusted evidence). */
export const tisPlanActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('ADD'),
    classSessionId: z.string().min(1),
    domain: z.enum([TIS_DOMAIN.EXAM, TIS_DOMAIN.ACADEMIC]),
    topicRefId: z.string().min(1),
    note: z.string().max(500).nullable().optional(),
  }),
  z.object({
    action: z.literal('UPDATE'),
    itemId: z.string().min(1),
    note: z.string().max(500).nullable(),
  }),
  z.object({
    action: z.literal('STATUS'),
    itemId: z.string().min(1),
    status: z.enum([TIS_RETEACH_STATUS.PLANNED, TIS_RETEACH_STATUS.COMPLETED, TIS_RETEACH_STATUS.DISMISSED]),
  }),
  z.object({
    action: z.literal('REORDER'),
    classSessionId: z.string().min(1),
    items: z
      .array(z.object({ id: z.string().min(1), position: z.number().int().positive() }))
      .min(1)
      .max(12),
  }),
])
export type TisPlanAction = z.infer<typeof tisPlanActionSchema>

export const tisConsentPostSchema = z.object({ grant: z.boolean() })

export { MIN_COHORT_LEARNERS }
