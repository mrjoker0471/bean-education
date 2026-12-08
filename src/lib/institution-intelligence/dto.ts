import { z } from 'zod'
import {
  II_ACTIVITY_WINDOW_DAYS,
  II_CONSENT_PURPOSE,
  II_DOMAIN,
  II_MIN_GROUP_LEARNERS,
} from './constants'

// ─── Aggregate-only DTO contracts ─────────────────────────────────────────────
// The structural privacy guarantee: NO schema below can represent a per-learner
// row, identifier or state. Every field is a count, a distribution, a ratio or
// a label snapshot — the Teacher Intelligence Studio structural guarantee,
// applied to institution scope. Tests pin this file's shapes.

export const iiBandCountsSchema = z.object({
  learning: z.number().int().nonnegative(),
  developing: z.number().int().nonnegative(),
  strong: z.number().int().nonnegative(),
  needsRevision: z.number().int().nonnegative(),
  insufficientEvidence: z.number().int().nonnegative(),
})
export type IiBandCounts = z.infer<typeof iiBandCountsSchema>

export const iiTopicAggregateSchema = z.object({
  domain: z.enum([II_DOMAIN.EXAM, II_DOMAIN.ACADEMIC]),
  refId: z.string().min(1),
  label: z.string().min(1), // display snapshot from evidence rows / catalogue titles
  learnersWithEvidence: z.number().int().nonnegative(),
  distinctEvidence: z.number().int().nonnegative(),
  correctDistinct: z.number().int().nonnegative(),
  weightedAccuracyPct: z.number().int().min(0).max(100).nullable(),
  bands: iiBandCountsSchema,
  verifiedBank: z.number().int().nonnegative().nullable(), // EXAM domain only — honest null for ACADEMIC
})
export type IiTopicAggregate = z.infer<typeof iiTopicAggregateSchema>

/** Evidence-signal readout over snapshot history — counts only, never a prediction. */
export const iiAttentionSignalSchema = z.object({
  direction: z.enum(['FEWER_SUPPORT_SIGNALS', 'MORE_SUPPORT_SIGNALS', 'UNCHANGED', 'INSUFFICIENT_HISTORY']),
  earliestDayKey: z.string().nullable(),
  latestDayKey: z.string().nullable(),
  earliestSupportSignals: z.number().int().nonnegative().nullable(),
  latestSupportSignals: z.number().int().nonnegative().nullable(),
  earliestWeightedAccuracyPct: z.number().int().min(0).max(100).nullable(),
  latestWeightedAccuracyPct: z.number().int().min(0).max(100).nullable(),
})
export type IiAttentionSignal = z.infer<typeof iiAttentionSignalSchema>

export const iiAttentionAreaSchema = iiTopicAggregateSchema.extend({
  score: z.number().int().nonnegative(),
  reasons: z.array(z.string().min(1)).min(1),
  signal: iiAttentionSignalSchema,
})
export type IiAttentionArea = z.infer<typeof iiAttentionAreaSchema>

/**
 * topicUniverse discloses WHERE the topic list came from:
 *  - EVIDENCE_DERIVED: topics exist only because contributing members have
 *    evidence rows (the honest EXAM-domain case — no syllabus binding exists).
 *  - ORG_CURRICULUM_PLUS_EVIDENCE: the institution's own ORG-visible academic
 *    courses contribute their full topic list, so topics without any evidence
 *    appear as topicsWithoutEvidence (UNKNOWN) — never fabricated.
 */
export const iiCoverageSchema = z.object({
  topicUniverse: z.enum(['EVIDENCE_DERIVED', 'ORG_CURRICULUM_PLUS_EVIDENCE']),
  topicsWithEvidence: z.number().int().nonnegative(),
  topicsWithoutEvidence: z.number().int().nonnegative(),
  topicsWithInsufficientEvidence: z.number().int().nonnegative(),
  topicsBanded: z.number().int().nonnegative(),
  totalDistinctEvidence: z.number().int().nonnegative(),
  weightedAccuracyPct: z.number().int().min(0).max(100).nullable(),
  bands: iiBandCountsSchema,
})
export type IiCoverage = z.infer<typeof iiCoverageSchema>

export const iiActivitySchema = z.object({
  windowDays: z.number().int().positive(),
  activeLearnersInWindow: z.number().int().nonnegative(),
  submittedAttemptsInWindow: z.number().int().nonnegative(),
  submittedAttemptsTotal: z.number().int().nonnegative(),
})
export type IiActivity = z.infer<typeof iiActivitySchema>

/** One cohort row — neutral metrics with sizes disclosed; no ranking language. */
export const iiCohortSummarySchema = z.object({
  groupId: z.string().min(1),
  name: z.string().min(1),
  status: z.enum(['ACTIVE', 'ARCHIVED']),
  enrolledCount: z.number().int().nonnegative(),
  consentedMembers: z.number().int().nonnegative(),
  membersWithEvidence: z.number().int().nonnegative(),
  topicDetailAllowed: z.boolean(),
  coverage: iiCoverageSchema.nullable(), // null while below the privacy floor — counts-only mode
})
export type IiCohortSummary = z.infer<typeof iiCohortSummarySchema>

export const iiExclusionsSchema = z.object({
  cohortsBelowMinimum: z.number().int().nonnegative(),
  consentedMembersOutsideQualifyingCohorts: z.number().int().nonnegative(),
})
export type IiExclusions = z.infer<typeof iiExclusionsSchema>

export const iiSnapshotPointSchema = z.object({
  dayKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  computedAt: z.string(),
  weightedAccuracyPct: z.number().int().min(0).max(100).nullable(),
  topicsWithEvidence: z.number().int().nonnegative(),
  totalDistinctEvidence: z.number().int().nonnegative(),
  bands: iiBandCountsSchema,
})
export type IiSnapshotPoint = z.infer<typeof iiSnapshotPointSchema>

export const iiTrendSchema = z.object({
  trendAvailable: z.boolean(),
  note: z.string().min(1),
  points: z.array(iiSnapshotPointSchema).max(30),
})
export type IiTrend = z.infer<typeof iiTrendSchema>

export const iiConsentStateSchema = z.object({
  purpose: z.string(),
  granted: z.boolean(),
  grantedAt: z.string().nullable(),
  withdrawnAt: z.string().nullable(),
})
export type IiConsentState = z.infer<typeof iiConsentStateSchema>

export const iiOrganizationPayloadSchema = z.object({
  organization: z.object({
    id: z.string(),
    name: z.string(),
    slug: z.string(),
    orgType: z.string(),
  }),
  viewerRole: z.string(),
  members: z.object({
    activeMembers: z.number().int().nonnegative(),
    consentedMembers: z.number().int().nonnegative(),
    membersWithEvidence: z.number().int().nonnegative(), // honest people-count over ALL consented members
  }),
  detailAllowed: z.boolean(), // structurally false until at least one cohort passes the floor
  coverage: iiCoverageSchema.nullable(),
  topics: z.array(iiTopicAggregateSchema),
  attention: z.array(iiAttentionAreaSchema),
  cohorts: z.object({
    activeCount: z.number().int().nonnegative(),
    archivedCount: z.number().int().nonnegative(),
    qualifyingCount: z.number().int().nonnegative(),
    summaries: z.array(iiCohortSummarySchema),
    summariesTruncated: z.boolean(),
  }),
  exclusions: iiExclusionsSchema,
  activity: iiActivitySchema,
  trend: iiTrendSchema,
  semantics: z.record(z.string(), z.string()),
  schemaVersion: z.number().int().positive(),
  algorithmVersion: z.number().int().positive(),
  generatedAt: z.string(),
})
export type IiOrganizationPayload = z.infer<typeof iiOrganizationPayloadSchema>

export const iiGroupPayloadSchema = z.object({
  organization: z.object({ id: z.string(), name: z.string() }),
  group: z.object({
    id: z.string(),
    name: z.string(),
    status: z.enum(['ACTIVE', 'ARCHIVED']),
    academicYear: z.string().nullable(),
    programmeLabel: z.string().nullable(),
    batchLabel: z.string().nullable(),
    sectionLabel: z.string().nullable(),
    trackLabel: z.string().nullable(),
  }),
  cohort: z.object({
    enrolledCount: z.number().int().nonnegative(),
    consentedMembers: z.number().int().nonnegative(),
    membersWithEvidence: z.number().int().nonnegative(),
    cohortMinimum: z.number().int().positive(),
    topicDetailAllowed: z.boolean(),
  }),
  coverage: iiCoverageSchema.nullable(),
  topics: z.array(iiTopicAggregateSchema),
  attention: z.array(iiAttentionAreaSchema),
  activity: iiActivitySchema,
  trend: iiTrendSchema,
  semantics: z.record(z.string(), z.string()),
  schemaVersion: z.number().int().positive(),
  algorithmVersion: z.number().int().positive(),
  generatedAt: z.string(),
})
export type IiGroupPayload = z.infer<typeof iiGroupPayloadSchema>

/** Body schema for the learner consent mutation (zod at the boundary). */
export const iiConsentPostSchema = z.object({ grant: z.boolean() })
export type IiConsentPost = z.infer<typeof iiConsentPostSchema>

export const II_CONSENT_PURPOSE_DTO = II_CONSENT_PURPOSE
export const II_ACTIVITY_WINDOW_DAYS_DTO = II_ACTIVITY_WINDOW_DAYS
export const II_MIN_GROUP_LEARNERS_DTO = II_MIN_GROUP_LEARNERS
