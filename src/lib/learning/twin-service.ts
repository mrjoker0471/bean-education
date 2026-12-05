// ─── Learning Digital Twin — DB-backed service (LEARNING-DIGITAL-TWIN-1) ──────
// Orchestrates one twin read:
//   1. recompute mastery through the EXISTING deterministic engines (fresh
//      source truth — the same recompute-then-read contract as
//      /api/learning/mastery; the twin never re-derives mastery itself),
//   2. build the existing graph map (reused verbatim — zero catalogue logic),
//   3. assemble the canonical twin state with the pure engine (./twin),
//   4. reconcile the persisted verified snapshot: an identical recomputation
//      writes NOTHING; a genuinely changed state records one new version with
//      a factual field-level diff of the previous verified state.
//
// Volatile metadata (computation time) never enters the canonical state or the
// fingerprint. Exam and academic domains stay structurally separate (separate
// snapshot rows keyed by domain + scope, separate engines, separate tables).

import { db } from '@/lib/db'
import { safeParse } from '@/lib/serialize'
import { recomputeTopicMastery } from './mastery'
import { recomputeAcademicTopicMastery } from './academic-mastery'
import { buildKnowledgeMap } from './graph-service'
import { assembleTwinState, canonicalStateJson, diffTwinStates, fingerprintState } from './twin'
import type {
  AcademicCourseSummaryDTO,
  AcademicKnowledgeMapDTO,
  GraphExamSummaryDTO,
  KnowledgeMapDTO,
} from './graph-dto'
import type {
  LearningTwinDTO,
  TwinChangeSummaryDTO,
  TwinStateDTO,
} from './twin-dto'
import { TWIN_ALGORITHM_VERSION, TWIN_SCHEMA_VERSION } from './twin-dto'
import type { AcademicViewer } from '@/lib/academic-server'

export interface TwinParams {
  domain: 'EXAM' | 'ACADEMIC'
  examSlug?: string | null
  courseSlug?: string | null
  tz?: string | null
}

export interface LearningTwinResult {
  twin: LearningTwinDTO
  exams: GraphExamSummaryDTO[] | null
  courses: AcademicCourseSummaryDTO[] | null
}

/** Parse a stored canonical state; null when unreadable or structurally foreign. */
function parseStoredState(raw: string | null): TwinStateDTO | null {
  if (!raw) return null
  const parsed = safeParse<TwinStateDTO>(raw, null as unknown as TwinStateDTO)
  if (!parsed || typeof parsed !== 'object') return null
  if (parsed.domain !== 'EXAM' && parsed.domain !== 'ACADEMIC') return null
  if (typeof parsed.scopeKey !== 'string' || !Array.isArray(parsed.topics) || !Array.isArray(parsed.nodes)) return null
  return parsed
}

function parseStoredChanges(raw: string | null): TwinChangeSummaryDTO | null {
  if (!raw) return null
  const parsed = safeParse<TwinChangeSummaryDTO>(raw, null as unknown as TwinChangeSummaryDTO)
  if (!parsed || typeof parsed !== 'object') return null
  if (!Array.isArray(parsed.topicChanges) || !parsed.catalogue) return null
  return parsed
}

/** Trust metadata for the scope — catalogue state, never a learner claim. */
function scopeTrustOf(map: KnowledgeMapDTO | AcademicKnowledgeMapDTO): string | null {
  if (map.domain === 'EXAM') return map.selectedExam?.syllabusStatus ?? null
  const course = map.selectedCourse
  if (!course) return null
  return `${course.publicationStatus} · ${course.visibility}`
}

async function reconcileSnapshot(
  guestId: string,
  domain: 'EXAM' | 'ACADEMIC',
  scopeKey: string,
  scopeLabel: string,
  state: TwinStateDTO,
  now: Date,
): Promise<Omit<LearningTwinDTO, 'state'>> {
  const fingerprint = fingerprintState(state)
  const stateJson = canonicalStateJson(state) // byte-identical to what the fingerprint covers

  let row = await db.learningTwinSnapshot.findUnique({
    where: { guestId_domain_scopeKey: { guestId, domain, scopeKey } },
  })

  if (!row) {
    try {
      await db.learningTwinSnapshot.create({
        data: {
          guestId,
          domain,
          scopeKey,
          scopeLabel,
          twinSchemaVersion: TWIN_SCHEMA_VERSION,
          twinAlgorithmVersion: TWIN_ALGORITHM_VERSION,
          version: 1,
          stateJson,
          stateFingerprint: fingerprint,
          previousFingerprint: null,
          changeSummaryJson: null,
          computedAt: now,
        },
      })
      return {
        fingerprint,
        version: 1,
        previousFingerprint: null,
        computedAt: now.toISOString(),
        reverifiedAt: now.toISOString(),
        reproduced: false, // first verified version — nothing to reproduce against yet
        changes: null,
        changeUnavailableReason: null,
      }
    } catch (err) {
      // Safe idempotent recomputation under concurrency: two computations of
      // the same source evidence can race on the FIRST snapshot (both saw no
      // row). The unique key (guestId, domain, scopeKey) makes exactly one of
      // them win; the loser re-reads the winner's row and continues through
      // the normal reconciliation below — converging on one row, never erroring.
      if ((err as { code?: string })?.code !== 'P2002') throw err
      row = await db.learningTwinSnapshot.findUnique({
        where: { guestId_domain_scopeKey: { guestId, domain, scopeKey } },
      })
      if (!row) throw err
    }
  }

  if (row.stateFingerprint === fingerprint) {
    // Idempotent recomputation: same source evidence + same algorithm ⇒ the
    // exact same state. ZERO database writes — the stored verified version
    // stands, and this read has just re-verified it against the source.
    return {
      fingerprint,
      version: row.version,
      previousFingerprint: row.previousFingerprint,
      computedAt: row.computedAt.toISOString(),
      reverifiedAt: now.toISOString(),
      reproduced: true,
      changes: parseStoredChanges(row.changeSummaryJson),
      changeUnavailableReason: null,
    }
  }

  // The source evidence (or the algorithm) genuinely changed since the stored
  // verified version. Record exactly one new version with a factual diff.
  // The next version is captured BEFORE any write so the returned metadata can
  // never depend on post-write row state.
  const nextVersion = row.version + 1
  const previousState = parseStoredState(row.stateJson)
  const comparable = previousState !== null && previousState.twinSchemaVersion === state.twinSchemaVersion
  const changes = comparable
    ? diffTwinStates({
        previous: previousState,
        next: state,
        fromFingerprint: row.stateFingerprint,
        toFingerprint: fingerprint,
        fromVersion: row.version,
        toVersion: nextVersion,
      })
    : null
  const changeUnavailableReason = comparable
    ? null
    : previousState === null
      ? 'The previous verified version could not be parsed; it was superseded without a field-level comparison.'
      : `The previous verified version used state schema v${previousState.twinSchemaVersion}; this version uses v${state.twinSchemaVersion}. The state was re-derived without a field-level comparison.`

  const changeSummaryJson =
    changes !== null ? JSON.stringify(changes) : null

  await db.learningTwinSnapshot.update({
    where: { id: row.id },
    data: {
      scopeLabel,
      twinSchemaVersion: TWIN_SCHEMA_VERSION,
      twinAlgorithmVersion: TWIN_ALGORITHM_VERSION,
      version: nextVersion,
      stateJson,
      stateFingerprint: fingerprint,
      previousFingerprint: row.stateFingerprint,
      changeSummaryJson,
      computedAt: now,
    },
  })

  return {
    fingerprint,
    version: nextVersion,
    previousFingerprint: row.stateFingerprint,
    computedAt: now.toISOString(),
    reverifiedAt: now.toISOString(),
    reproduced: false,
    changes,
    changeUnavailableReason,
  }
}

/**
 * Build (and idempotently persist) the verified Learning Digital Twin for one
 * scope. Returns null when the scope does not exist (or, for academic, is not
 * visible to the viewer) — the route maps that to an honest 404.
 */
export async function buildLearningTwin(
  guestId: string,
  params: TwinParams,
  now = new Date(),
  academicViewer?: AcademicViewer,
): Promise<LearningTwinResult | null> {
  if (params.domain === 'ACADEMIC') {
    // Fresh source truth through the existing deterministic engine first.
    await recomputeAcademicTopicMastery(guestId)
    const map = (await buildKnowledgeMap(guestId, { domain: 'ACADEMIC', courseSlug: params.courseSlug, tz: params.tz }, now, academicViewer)) as AcademicKnowledgeMapDTO
    if (map.domain !== 'ACADEMIC') return null
    if (!map.selectedCourse) return null // unknown slug OR a course this viewer cannot see — honest 404

    const state = assembleTwinState({
      domain: 'ACADEMIC',
      scopeKey: map.selectedCourse.slug,
      scopeLabel: map.selectedCourse.title,
      scopeTrust: scopeTrustOf(map),
      tree: map.tree,
      coverage: map.courseCoverage,
      unresolvedEvidenceCount: map.unresolvedEvidenceCount,
    })
    const meta = await reconcileSnapshot(guestId, 'ACADEMIC', map.selectedCourse.slug, map.selectedCourse.title, state, now)
    return { twin: { state, ...meta }, exams: null, courses: map.courses }
  }

  // EXAM domain — fresh source truth through the existing deterministic engine.
  await recomputeTopicMastery(guestId)
  const map = (await buildKnowledgeMap(guestId, { domain: 'EXAM', examSlug: params.examSlug, tz: params.tz }, now)) as KnowledgeMapDTO
  if (map.domain !== 'EXAM') return null
  if (!map.selectedExam) return null // unknown slug or an empty catalogue — honest 404

  const state = assembleTwinState({
    domain: 'EXAM',
    scopeKey: map.selectedExam.slug,
    scopeLabel: map.selectedExam.name,
    scopeTrust: scopeTrustOf(map),
    tree: map.tree,
    coverage: map.examCoverage,
    unresolvedEvidenceCount: map.unresolvedEvidenceCount,
  })
  const meta = await reconcileSnapshot(guestId, 'EXAM', map.selectedExam.slug, map.selectedExam.name, state, now)
  return { twin: { state, ...meta }, exams: map.exams, courses: null }
}
