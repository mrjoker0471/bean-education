// ─── Coordinated AI Education Workforce (CAEW-1) — evidence specialist ────────
// DETERMINISTIC — this module never calls a model and never writes a table.
// It reads the requesting learner's OWN twin state through the existing
// owner-scoped service (`buildLearningTwin`, which itself recomputes mastery
// through the existing deterministic engines) and copies topic states verbatim
// into the validated EvidenceBriefDTO.
//
// Honesty rules (pinned by tests):
//   • Provenance is COPIED from the twin, never recomputed, never inferred —
//     this specialist invents nothing.
//   • Zero topics with any evidence ⇒ the specialist abstains (an honest
//     terminal state), and the coordinator makes NO model call at all.
//   • Topics beyond MAX_TOPICS_IN_BRIEF are omitted with an honest count —
//     evidence-bearing topics first, then the rest (never silent truncation).
//   • The brief carries no answers, no attempt ids, no free learner text.

import { buildLearningTwin } from '@/lib/learning/twin-service'
import { resolveAcademicViewer } from '@/lib/academic-server'
import type { TwinTopicNodeDTO } from '@/lib/learning/twin-dto'
import { MAX_TOPICS_IN_BRIEF } from '../constants'
import { digestOf } from '../digest'
import {
  evidenceBriefSchema,
  type EvidenceBriefDTO,
  type WorkforceDomain,
} from '../contracts'

export interface EvidenceSpecialistInput {
  guestId: string
  domain: WorkforceDomain
  examSlug?: string | null
  courseSlug?: string | null
  tz?: string | null
}

export type EvidenceSpecialistResult =
  | { ok: true; brief: EvidenceBriefDTO }
  /** The scope does not exist (honest 404-equivalent for the caller). */
  | { ok: false; reason: 'SCOPE_NOT_FOUND' }
  /** The scope exists but holds zero evidence-bearing topics — honest abstention. */
  | { ok: false; reason: 'INSUFFICIENT_EVIDENCE'; scope: { domain: WorkforceDomain; scopeKey: string; scopeLabel: string; scopeTrust: string | null }; twinFingerprint: string; twinVersion: number; masterySemantics: { minEvidenceQuestions: number; strongThreshold: number; developingThreshold: number }; counts: Record<string, number> }

/** Topics that carry any evidence at all (provenance present = a real mastery row exists). */
function hasEvidence(topic: TwinTopicNodeDTO): boolean {
  return topic.provenance !== null
}

/**
 * Order topics deterministically: evidence-bearing first (stronger evidence =
 * more distinct answers first; ties broken by nodeId), then the rest by
 * nodeId. The brief cap then keeps the evidence-bearing subset intact.
 */
function orderTopics(topics: TwinTopicNodeDTO[]): TwinTopicNodeDTO[] {
  const withEvidence = topics
    .filter(hasEvidence)
    .sort((a, b) => {
      const evDiff = (b.provenance?.distinctEvidence ?? 0) - (a.provenance?.distinctEvidence ?? 0)
      if (evDiff !== 0) return evDiff
      return a.nodeId < b.nodeId ? -1 : a.nodeId > b.nodeId ? 1 : 0
    })
  const rest = topics.filter(t => !hasEvidence(t)).sort((a, b) => (a.nodeId < b.nodeId ? -1 : a.nodeId > b.nodeId ? 1 : 0))
  return [...withEvidence, ...rest]
}

export async function runEvidenceSpecialist(input: EvidenceSpecialistInput, now = new Date()): Promise<EvidenceSpecialistResult> {
  // The twin read is owner-scoped by construction: it queries only rows keyed
  // by THIS guestId, and academic-course visibility follows the existing
  // ACADEMIC-CATALOG-1 guard (invisible course = honest 404). The academic
  // viewer is resolved server-side from the session — never from the request.
  const academicViewer = input.domain === 'ACADEMIC' ? await resolveAcademicViewer() : undefined
  const result = await buildLearningTwin(
    input.guestId,
    { domain: input.domain, examSlug: input.examSlug ?? null, courseSlug: input.courseSlug ?? null, tz: input.tz ?? null },
    now,
    academicViewer,
  )
  if (!result) return { ok: false, reason: 'SCOPE_NOT_FOUND' }

  const { twin } = result
  const state = twin.state
  const ordered = orderTopics(state.topics)
  const kept = ordered.slice(0, MAX_TOPICS_IN_BRIEF)
  const topicsOmitted = Math.max(0, ordered.length - kept.length)

  const counts = { ...state.countsByCategory }

  // Zero evidence anywhere in scope ⇒ honest abstention BEFORE any model call.
  const evidenceBearing = state.topics.filter(hasEvidence).length
  if (evidenceBearing === 0) {
    return {
      ok: false,
      reason: 'INSUFFICIENT_EVIDENCE',
      scope: { domain: state.domain, scopeKey: state.scopeKey, scopeLabel: state.scopeLabel, scopeTrust: state.scopeTrust },
      twinFingerprint: twin.fingerprint,
      twinVersion: twin.version,
      masterySemantics: { ...state.masterySemantics },
      counts,
    }
  }

  const topics: TwinTopicNodeDTO[] = kept.map(t => ({
    nodeId: t.nodeId,
    label: t.label,
    category: t.category,
    assessable: t.assessable,
    provenance: t.provenance,
  }))

  const briefDraft = {
    briefSchemaVersion: 1 as const,
    scope: {
      domain: state.domain,
      scopeKey: state.scopeKey,
      scopeLabel: state.scopeLabel,
      scopeTrust: state.scopeTrust,
    },
    masterySemantics: { ...state.masterySemantics },
    twinFingerprint: twin.fingerprint,
    twinVersion: twin.version,
    topics: topics.map(t => ({
      nodeId: t.nodeId,
      label: t.label,
      category: t.category,
      assessable: t.assessable,
      provenance: t.provenance,
    })),
    topicsOmitted,
    countsByCategory: counts,
    generatedAt: now.toISOString(),
  }

  // The digest anchors provenance for the whole review — computed over the
  // draft WITHOUT the digest field itself (self-reference would be unstable).
  const evidenceDigest = digestOf(briefDraft)
  const brief = evidenceBriefSchema.parse({ ...briefDraft, evidenceDigest })
  return { ok: true, brief }
}
