// ─── Coordinated AI Education Workforce (CAEW-1) — versioned contracts ────────
// Every boundary in the workforce exchanges data through one of these zod
// STRICT schemas. Rules carried over from the charter §12.1 contract and the
// platform's aggregate-surface discipline (TIS/II/ERI):
//   • Model outputs are untrusted input — the strategy schema cannot be
//     satisfied by prose, extra fields, or invented vocabulary (`.strict()`
//     rejects anything undisclosed).
//   • No schema here can represent a per-attempt row, an answer, or a mastery
//     score the model could set — the mastery vocabulary in payloads is copied
//     verbatim from the deterministic twin (provenance), never asserted.
//   • Evidence references must resolve server-side or the carrying output is
//     dropped with an honest count — resolution never trusts the model.

import { z } from 'zod'
import {
  MAX_RECOMMENDATIONS,
  MAX_TOPICS_IN_BRIEF,
  MAX_UNKNOWN_ITEMS,
  RECOMMENDATION_RATIONALE_MAX,
  WORKFORCE_CONTRACT_VERSION,
  WORKFORCE_ALGORITHM_VERSION,
  EVIDENCE_SPECIALIST_VERSION,
  STRATEGY_SPECIALIST_VERSION,
  WORKFORCE_RUN_STATUS,
  WORKFORCE_FAILURE_REASON,
  WORKFORCE_SEMANTICS_NOTES,
} from './constants'

/** The five honest twin categories — imported from the twin contract, never redefined. */
import type { TwinTopicCategory } from '@/lib/learning/twin-dto'
import { TWIN_SCHEMA_VERSION, TWIN_ALGORITHM_VERSION } from '@/lib/learning/twin-dto'

export const WORKFORCE_DOMAIN_VALUES = ['EXAM', 'ACADEMIC'] as const
export type WorkforceDomain = (typeof WORKFORCE_DOMAIN_VALUES)[number]

const SLUG_PATTERN = /^[a-z0-9][a-z0-9-_]{0,127}$/

// ─── Request contract ────────────────────────────────────────────────────────

/** The run request. tz is the learner timezone (validated like the learning routes). */
export const workforceRunRequestSchema = z
  .object({
    guestId: z.string().min(8).max(64),
    domain: z.enum(WORKFORCE_DOMAIN_VALUES),
    examSlug: z.string().regex(SLUG_PATTERN).nullish(),
    courseSlug: z.string().regex(SLUG_PATTERN).nullish(),
    tz: z.string().max(64).nullish(),
  })
  .strict()
export type WorkforceRunRequest = z.infer<typeof workforceRunRequestSchema>

// ─── EvidenceBriefDTO (evidence specialist output) ───────────────────────────

/** Topic state copied verbatim from the twin — the specialist never recomputes it. */
export const briefTopicSchema = z
  .object({
    nodeId: z.string().min(1).max(200),
    label: z.string().min(1).max(200),
    category: z.string().min(1).max(40),
    assessable: z.boolean(),
    provenance: z
      .object({
        masteryStatus: z.string().min(1).max(40),
        accuracyPct: z.number().min(0).max(100).nullable(),
        distinctEvidence: z.number().int().min(0),
        attemptCount: z.number().int().min(0),
        correctDistinct: z.number().int().min(0),
        statusReason: z.string().max(300).nullable(),
        lastActivityAt: z.string().max(40).nullable(),
      })
      .strict()
      .nullable(),
  })
  .strict()
export type BriefTopic = z.infer<typeof briefTopicSchema>

const briefTopicArray = z.array(briefTopicSchema).max(MAX_TOPICS_IN_BRIEF)

/**
 * The evidence brief: the ONLY data the strategy specialist ever sees. Derived
 * exclusively from the requesting learner's own twin state (deterministic),
 * capped at MAX_TOPICS_IN_BRIEF with an honest omission count. No free text
 * beyond catalogue labels — nothing a prompt could inject through content.
 */
export const evidenceBriefSchema = z
  .object({
    briefSchemaVersion: z.literal(1),
    scope: z
      .object({
        domain: z.enum(WORKFORCE_DOMAIN_VALUES),
        scopeKey: z.string().regex(SLUG_PATTERN),
        scopeLabel: z.string().min(1).max(200),
        scopeTrust: z.string().max(120).nullable(),
      })
      .strict(),
    /** Pinned mastery semantics, re-exported verbatim from the twin state (never redefined). */
    masterySemantics: z.object({
      minEvidenceQuestions: z.number().int(),
      strongThreshold: z.number().int(),
      developingThreshold: z.number().int(),
    }),
    twinFingerprint: z.string().min(8).max(80),
    twinVersion: z.number().int().min(1),
    topics: briefTopicArray,
    /** Honest count of scope topics omitted by the brief cap (0 when everything fit). */
    topicsOmitted: z.number().int().min(0),
    countsByCategory: z.record(z.string(), z.number().int().min(0)),
    /** sha256 over the canonical brief JSON — provenance anchor for the whole review. */
    evidenceDigest: z.string().min(16).max(80),
    generatedAt: z.string().min(1).max(40),
  })
  .strict()
export type EvidenceBriefDTO = z.infer<typeof evidenceBriefSchema>

// ─── Strategy specialist output contract (the MODEL boundary) ────────────────

/**
 * The action allowlist: every verb maps to a REAL BEAN capability (practice
 * engine, revision ladder, mistake ledger, planner, classes/teachers, attempts).
 * A recommendation whose action falls outside this set cannot be expressed —
 * the schema refuses it before any human sees it.
 */
export const STRATEGY_ACTION_VALUES = [
  'PRACTICE_TOPIC', // run practice questions on the cited topic
  'STRENGTHEN_EVIDENCE', // below the distinct-question floor — answer more verified questions
  'REVIEW_MISTAKES', // revisit the recorded mistake ledger for the topic
  'REVISE_TOPIC', // follow the existing revision schedule
  'PLAN_SESSION', // add a focused study session for the topic
  'ASK_TEACHER', // bring the topic to a class or teacher
] as const
export type StrategyAction = (typeof STRATEGY_ACTION_VALUES)[number]

export const strategyRecommendationSchema = z
  .object({
    action: z.enum(STRATEGY_ACTION_VALUES),
    /** 1-3 topic nodeIds cited as evidence; EVERY element must resolve to a brief topic. */
    evidenceRefIds: z.array(z.string().min(1).max(200)).min(1).max(3),
    rationale: z.string().min(1).max(RECOMMENDATION_RATIONALE_MAX),
    confidence: z.enum(['LOW', 'MEDIUM', 'HIGH']),
    limitation: z.string().max(300).nullish(),
  })
  .strict()
export type StrategyRecommendation = z.infer<typeof strategyRecommendationSchema>

/**
 * What the model must return. `INSUFFICIENT_EVIDENCE` is a first-class honest
 * outcome (the charter's distinction rule): the specialist may abstain, and
 * abstention is never folded into a fake success.
 */
export const strategyOutputSchema = z
  .object({
    status: z.enum(['COMPLETED', 'INSUFFICIENT_EVIDENCE']),
    recommendations: z.array(strategyRecommendationSchema).max(MAX_RECOMMENDATIONS),
    unknowns: z.array(z.string().min(1).max(200)).max(MAX_UNKNOWN_ITEMS),
  })
  .strict()
export type StrategyOutputDTO = z.infer<typeof strategyOutputSchema>

/** The strategy specialist's terminal envelope after server-side validation. */
export const strategyValidatedSchema = z
  .object({
    status: z.enum(['COMPLETED', 'INSUFFICIENT_EVIDENCE']),
    recommendations: z.array(strategyRecommendationSchema).max(MAX_RECOMMENDATIONS),
    unknowns: z.array(z.string().min(1).max(200)).max(MAX_UNKNOWN_ITEMS),
    /** Count of recommendations dropped because their evidenceRefIds did not resolve. */
    droppedUnresolved: z.number().int().min(0),
  })
  .strict()
export type StrategyValidatedDTO = z.infer<typeof strategyValidatedSchema>

// ─── StudyReviewDTO (the persisted payload) ──────────────────────────────────

export const studyReviewPayloadSchema = z
  .object({
    payloadSchemaVersion: z.literal(1),
    workforceAlgorithmVersion: z.literal(WORKFORCE_ALGORITHM_VERSION),
    status: z.enum([WORKFORCE_RUN_STATUS.COMPLETED, WORKFORCE_RUN_STATUS.ABSTAINED, WORKFORCE_RUN_STATUS.FAILED]),
    request: z
      .object({
        domain: z.enum(WORKFORCE_DOMAIN_VALUES),
        scopeKey: z.string().regex(SLUG_PATTERN),
        scopeLabel: z.string().min(1).max(200),
        tz: z.string().max(64),
      })
      .strict(),
    scopeTrust: z.string().max(120).nullable(),
    /** Twin provenance — the deterministic source the brief was built from. */
    twin: z
      .object({
        fingerprint: z.string().min(8).max(80),
        version: z.number().int().min(1),
        schemaVersion: z.literal(TWIN_SCHEMA_VERSION),
        algorithmVersion: z.literal(TWIN_ALGORITHM_VERSION),
      })
      .strict(),
    masterySemantics: z.object({
      minEvidenceQuestions: z.number().int(),
      strongThreshold: z.number().int(),
      developingThreshold: z.number().int(),
    }),
    evidenceSummary: z
      .object({
        topicsInBrief: z.number().int().min(0),
        topicsOmitted: z.number().int().min(0),
        countsByCategory: z.record(z.string(), z.number().int().min(0)),
        evidenceDigest: z.string().min(16).max(80),
      })
      .strict(),
    recommendations: z.array(strategyRecommendationSchema).max(MAX_RECOMMENDATIONS),
    uncertainty: z
      .object({
        unknowns: z.array(z.string().min(1).max(200)).max(MAX_UNKNOWN_ITEMS),
        droppedUnresolved: z.number().int().min(0),
        abstained: z.boolean(),
        failureReason: z.string().max(40).nullable(),
      })
      .strict(),
    provenance: z
      .object({
        workforceContractVersion: z.literal(WORKFORCE_CONTRACT_VERSION),
        evidenceSpecialistVersion: z.literal(EVIDENCE_SPECIALIST_VERSION),
        strategySpecialistVersion: z.literal(STRATEGY_SPECIALIST_VERSION),
        adapterId: z.string().max(80).nullable(),
        modelCallCount: z.number().int().min(0).max(1),
      })
      .strict(),
    semanticsNotes: z.object({
      modelAssistance: z.string(),
      evidenceSource: z.string(),
      humanDecision: z.string(),
      boundedDelegation: z.string(),
    }),
    computedAt: z.string().min(1).max(40),
  })
  .strict()
export type StudyReviewPayloadDTO = z.infer<typeof studyReviewPayloadSchema>

/** Response envelope for a run: the persisted payload + volatile delivery metadata. */
export interface StudyReviewResponseDTO {
  reviewId: string
  payload: StudyReviewPayloadDTO
  /** True when an identical completed review inside the replay window was returned verbatim. */
  reused: boolean
}

/** Owner-facing review-history list row. */
export interface StudyReviewListRowDTO {
  id: string
  domain: WorkforceDomain
  scopeKey: string
  scopeLabel: string
  status: StudyReviewPayloadDTO['status']
  modelCallCount: number
  createdAt: string
}

export interface StudyReviewListDTO {
  reviews: StudyReviewListRowDTO[]
  truncated: boolean
}

// ─── Payload assembly (deterministic synthesizer helpers) ────────────────────

export function buildSemanticsNotes() {
  return { ...WORKFORCE_SEMANTICS_NOTES }
}

/** Stable failure-class names only — internal error text never enters payloads. */
export function failureReasonOf(reason: keyof typeof WORKFORCE_FAILURE_REASON): string {
  return WORKFORCE_FAILURE_REASON[reason]
}

export const WORKFORCE_STATUS = WORKFORCE_RUN_STATUS

/**
 * Canonical JSON for digesting: recursive key-sorted serialization — the same
 * recipe as the twin/proof canonicalization (determinism across requests).
 */
export function canonicalWorkforceJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(canonicalWorkforceJson).join(',')}]`
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalWorkforceJson(v)}`).join(',')}}`
}

// Digest helpers (sha256 over the canonical form) live in ./digest — this file
// stays client-safe (the UI imports these types and schemas) and never imports
// node:crypto or any server module.
