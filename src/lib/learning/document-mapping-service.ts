// ─── RIISHE Personal Learning Intelligence — DB-backed mapping service ────────
// (RIISHE-PERSONAL-LEARNING-INTELLIGENCE-1)
//
// Orchestrates the verified document→curriculum mapping lifecycle on top of
// the EXISTING systems, reusing them instead of duplicating them:
//   • node identity comes from ./graph (the single authority on the grammar),
//   • the concept universe for "concepts without mapped material" comes from
//     the existing buildKnowledgeMap — the SAME tree the Knowledge Map, the
//     Digital Twin and Proofs use, so every surface agrees on what exists,
//   • collectTopicStates is reused from ./proof,
//   • suggestions are deterministic over the analysis the RIISHE pipeline
//     already produced — no new document processing, no new LLM call.
//
// This service NEVER writes TopicMastery / AcademicTopicMastery / LearningProof
// rows and never touches the mastery thresholds. Document activity and mapping
// counts cannot change mastery or proof eligibility.
//
// Ownership contract: every learner-scoped entry point receives an already
// validated guestId; the route layer has run assertLearningOwner (fail-closed).
// All queries are owner-scoped — one learner can never discover another
// learner's mappings.

import { db } from '@/lib/db'
import { safeParse } from '@/lib/serialize'
import { parseAcademicNodeId, parseExamNodeId } from './graph'
import { buildKnowledgeMap } from './graph-service'
import { claimedStudentIdFor } from './scope'
import { collectTopicStates } from './proof'
import type { AcademicViewer } from '@/lib/academic-server'
import type {
  AcademicCourseSummaryDTO,
  AcademicKnowledgeMapDTO,
  DomainMapDTO,
  GraphExamSummaryDTO,
  GraphTopicNodeDTO,
  KnowledgeMapDTO,
} from './graph-dto'
import type {
  DocumentMappingDTO,
  DocumentMappingsForDocumentResponseDTO,
  DocumentMappingEvidenceKind,
  DocumentMappingOrigin,
  DocumentMappingStaleReason,
  DocumentMappingStatus,
  DocumentMappingsResponseDTO,
  SuggestDocumentMappingsResponseDTO,
  UnmappedConceptDTO,
} from './document-mapping-dto'
import {
  DOCUMENT_MAPPING_ALGORITHM_VERSION,
  DOCUMENT_MAPPING_SCHEMA_VERSION,
  DOCUMENT_MAPPING_SEMANTICS,
  LIVE_MAPPING_STATUSES,
  isLiveMappingStatus,
} from './document-mapping-dto'
import {
  buildAcademicTopicNodeId,
  buildExamTopicNodeId,
  canTransition,
  clampLocator,
  clampNote,
  evidenceTextDigest,
  initialStatusFor,
  liveActiveKey,
  normalizeEvidencePages,
  rankCandidates,
  stalenessOf,
  STALE_REASON_COPY,
  SUGGESTION_NOTE,
  SUGGESTION_PROVENANCE,
  MAX_SUGGESTIONS_PER_RUN,
  MAX_ANALYSED_TOPICS_CONSIDERED,
  MAX_CANDIDATES_PER_TOPIC,
  transitionRefusal,
  type SuggestionSourceTopic,
} from './document-mapping'

/** Honest bound on the returned mapping list (history accumulates; never silent). */
export const MAX_MAPPING_PAGE = 100

export type MappingRow = {
  id: string
  guestId: string
  studentId: string | null
  domain: string
  documentId: string
  documentTitle: string
  documentContentHash: string
  nodeId: string
  targetRefId: string
  targetLabel: string
  scopeKey: string
  scopeLabel: string
  status: string
  origin: string
  suggestedBy: string | null
  originNote: string | null
  evidenceKind: string
  evidencePagesJson: string | null
  evidenceLocator: string | null
  evidenceTextDigest: string | null
  confirmedAt: Date | null
  confirmedByStudentId: string | null
  verifiedAt: Date | null
  verifiedByStudentId: string | null
  rejectedAt: Date | null
  rejectReason: string | null
  revokedAt: Date | null
  revokedReason: string | null
  revokedByStudentId: string | null
  staleReason: string | null
  staleFormerStatus: string | null
  staleCheckedAt: Date | null
  supersedesMappingId: string | null
  createdAt: Date
  updatedAt: Date
}

export interface ResolvedTarget {
  refId: string
  label: string
  chainLabel: string
  scopeKey: string
  scopeLabel: string
}

// ─── Target resolution (reuses the graph grammar + catalogue chain queries) ───

export async function resolveMappingTarget(domain: 'EXAM' | 'ACADEMIC', nodeId: string): Promise<ResolvedTarget | null> {
  if (domain === 'EXAM') {
    const parsed = parseExamNodeId(nodeId)
    if (!parsed || !parsed.topic || !parsed.unit || !parsed.subject || !parsed.stage) return null
    const topic = await db.topic.findFirst({
      where: {
        slug: parsed.topic,
        unit: {
          slug: parsed.unit,
          subject: {
            slug: parsed.subject,
            stage: { slug: parsed.stage, exam: { slug: parsed.exam } },
          },
        },
      },
      select: {
        id: true,
        name: true,
        unit: {
          select: {
            name: true,
            subject: {
              select: {
                name: true,
                stage: {
                  select: {
                    name: true,
                    exam: { select: { slug: true, name: true } },
                  },
                },
              },
            },
          },
        },
      },
    })
    if (!topic) return null
    const exam = topic.unit.subject.stage.exam
    return {
      refId: topic.id,
      label: topic.name,
      chainLabel: [exam.name, topic.unit.subject.stage.name, topic.unit.subject.name, topic.unit.name, topic.name].join(' › '),
      scopeKey: exam.slug,
      scopeLabel: exam.name,
    }
  }
  const parsed = parseAcademicNodeId(nodeId)
  if (!parsed) return null
  const topic = await db.academicTopic.findUnique({
    where: { id: parsed.topic },
    select: {
      id: true,
      title: true,
      unit: {
        select: {
          id: true,
          title: true,
          paper: {
            select: {
              id: true,
              title: true,
              semester: {
                select: {
                  semesterNumber: true,
                  label: true,
                  course: { select: { slug: true, title: true } },
                },
              },
            },
          },
        },
      },
    },
  })
  if (!topic) return null
  // Chain integrity: the node id must match the actual curriculum chain
  // (the same rule the graph applies to academic topic details).
  if (
    topic.unit.id !== parsed.unit ||
    topic.unit.paper.id !== parsed.paper ||
    topic.unit.paper.semester.semesterNumber.toString() !== parsed.semester ||
    topic.unit.paper.semester.course.slug !== parsed.course
  ) {
    return null
  }
  const course = topic.unit.paper.semester.course
  return {
    refId: topic.id,
    label: topic.title,
    chainLabel: [
      course.title,
      `Semester ${topic.unit.paper.semester.semesterNumber}${topic.unit.paper.semester.label ? ` (${topic.unit.paper.semester.label})` : ''}`,
      topic.unit.paper.title,
      topic.unit.title,
      topic.title,
    ].join(' › '),
    scopeKey: course.slug,
    scopeLabel: course.title,
  }
}

/** Guard: only topic-depth node ids of the given domain are mapping targets. */
export function isTopicDepthNodeId(domain: 'EXAM' | 'ACADEMIC', nodeId: string): boolean {
  const segments = nodeId.split(':')
  if (domain === 'EXAM') return parseExamNodeId(nodeId) !== null && segments.length === 6
  return parseAcademicNodeId(nodeId) !== null && segments.length === 6
}

// ─── Row → DTO ────────────────────────────────────────────────────────────────

function parsePages(raw: string | null): number[] | null {
  if (!raw) return null
  const parsed = safeParse<number[]>(raw, [])
  if (!Array.isArray(parsed) || parsed.length === 0) return null
  return parsed.filter(p => typeof p === 'number' && Number.isInteger(p) && p >= 1)
}

export function mappingRowToDTO(
  row: MappingRow,
  extras: { documentContentMatches: boolean | null; targetResolved: boolean; targetChainLabel: string | null },
): DocumentMappingDTO {
  return {
    schemaVersion: DOCUMENT_MAPPING_SCHEMA_VERSION,
    id: row.id,
    status: row.status as DocumentMappingStatus,
    origin: row.origin as DocumentMappingOrigin,
    suggestedBy: row.suggestedBy,
    originNote: row.originNote,
    domain: row.domain as 'EXAM' | 'ACADEMIC',
    scopeKey: row.scopeKey,
    scopeLabel: row.scopeLabel,
    documentId: row.documentId,
    documentTitle: row.documentTitle,
    documentContentMatches: extras.documentContentMatches,
    nodeId: row.nodeId,
    targetLabel: row.targetLabel,
    targetChainLabel: extras.targetChainLabel,
    targetResolved: extras.targetResolved,
    evidence: {
      kind: row.evidenceKind as DocumentMappingEvidenceKind,
      pages: parsePages(row.evidencePagesJson),
      locator: row.evidenceLocator,
      textDigest: row.evidenceTextDigest,
    },
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    confirmedAt: row.confirmedAt ? row.confirmedAt.toISOString() : null,
    verifiedAt: row.verifiedAt ? row.verifiedAt.toISOString() : null,
    rejectedAt: row.rejectedAt ? row.rejectedAt.toISOString() : null,
    rejectReason: row.rejectReason,
    revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
    revokedReason: row.revokedReason,
    staleReason: (row.staleReason as DocumentMappingStaleReason | null) ?? null,
    staleFormerStatus: (row.staleFormerStatus as DocumentMappingStatus | null) ?? null,
    staleCheckedAt: row.staleCheckedAt ? row.staleCheckedAt.toISOString() : null,
    supersedesMappingId: row.supersedesMappingId,
  }
}

// ─── Staleness finalization (bounded to the fetched page) ─────────────────────

interface Freshness {
  documentExists: boolean
  documentContentHashNow: string | null
  targetResolvedNow: boolean
  targetRefIdNow: string | null
}

async function freshnessFor(rows: MappingRow[]): Promise<Map<string, Freshness>> {
  const result = new Map<string, Freshness>()
  if (rows.length === 0) return result
  const docIds = [...new Set(rows.map(r => r.documentId))]
  const docs = await db.studyDocument.findMany({
    where: { id: { in: docIds } },
    select: { id: true, contentHash: true },
  })
  const docHashById = new Map(docs.map(d => [d.id, d.contentHash]))
  for (const row of rows) {
    const docHash = docHashById.get(row.documentId) ?? null
    const target = await resolveMappingTarget(row.domain as 'EXAM' | 'ACADEMIC', row.nodeId)
    result.set(row.id, {
      documentExists: docHash !== null,
      documentContentHashNow: docHash,
      targetResolvedNow: target !== null,
      targetRefIdNow: target ? target.refId : null,
    })
  }
  return result
}

/**
 * Detect and persist staleness for LIVE rows only. Detection is system work —
 * a stale mapping keeps its former status and its history; it is never
 * deleted and never silently reinterpreted. Bounded by the fetched page.
 * Returns the rows that were transitioned.
 */
export async function finalizeStaleness(rows: MappingRow[], now: Date): Promise<MappingRow[]> {
  const liveRows = rows.filter(r => isLiveMappingStatus(r.status))
  if (liveRows.length === 0) return []
  const freshness = await freshnessFor(liveRows)
  const transitioned: MappingRow[] = []
  for (const row of liveRows) {
    const f = freshness.get(row.id)
    if (!f) continue
    const reason = stalenessOf({
      documentExists: f.documentExists,
      documentContentHashNow: f.documentContentHashNow,
      documentContentHashAtMapping: row.documentContentHash,
      targetResolvedNow: f.targetResolvedNow,
      targetRefIdNow: f.targetRefIdNow,
      targetRefIdAtMapping: row.targetRefId,
    })
    if (!reason) continue
    const updated = (await db.documentTopicMapping.update({
      where: { id: row.id },
      data: {
        status: 'STALE',
        staleReason: reason,
        staleFormerStatus: row.status,
        staleCheckedAt: now,
        activeKey: null,
      },
    })) as unknown as MappingRow
    transitioned.push(updated)
  }
  return transitioned
}

// ─── Scope helpers ────────────────────────────────────────────────────────────

function scopeLabelOf(map: DomainMapDTO, scopeKey: string): string {
  if (map.domain === 'EXAM') {
    const exam = (map as KnowledgeMapDTO).selectedExam
    if (exam && exam.slug === scopeKey) return exam.name
    const listed = (map as KnowledgeMapDTO).exams?.find((e: GraphExamSummaryDTO) => e.slug === scopeKey)
    return listed ? listed.name : scopeKey
  }
  const course = (map as AcademicKnowledgeMapDTO).selectedCourse
  if (course && course.slug === scopeKey) return course.title
  const listed = (map as AcademicKnowledgeMapDTO).courses?.find((c: AcademicCourseSummaryDTO) => c.slug === scopeKey)
  return listed ? listed.title : scopeKey
}

async function buildScopeMap(
  guestId: string,
  params: { domain: 'EXAM' | 'ACADEMIC'; examSlug?: string | null; courseSlug?: string | null; tz?: string | null },
  now: Date,
  academicViewer?: AcademicViewer,
): Promise<DomainMapDTO | null> {
  if (params.domain === 'ACADEMIC') {
    const map = (await buildKnowledgeMap(guestId, { domain: 'ACADEMIC', courseSlug: params.courseSlug, tz: params.tz }, now, academicViewer)) as AcademicKnowledgeMapDTO
    if (map.domain !== 'ACADEMIC') return null
    if (!map.selectedCourse) return null
    return map
  }
  const map = (await buildKnowledgeMap(guestId, { domain: 'EXAM', examSlug: params.examSlug, tz: params.tz }, now)) as KnowledgeMapDTO
  if (map.domain !== 'EXAM') return null
  if (!map.selectedExam) return null
  return map
}

// ─── LIST ─────────────────────────────────────────────────────────────────────

export interface MappingListParams {
  domain: 'EXAM' | 'ACADEMIC'
  examSlug?: string | null
  courseSlug?: string | null
  tz?: string | null
}

export type MappingListResult =
  | { ok: true; response: DocumentMappingsResponseDTO }
  | { ok: false; code: 'SCOPE_NOT_FOUND' }

/**
 * The learner's mappings for one scope, with deterministic staleness
 * finalization and the honest unmapped-concept view. The concept universe is
 * the existing Knowledge Map tree — the same source every other learning
 * surface uses.
 */
export async function listDocumentMappings(
  guestId: string,
  params: MappingListParams,
  now = new Date(),
  academicViewer?: AcademicViewer,
): Promise<MappingListResult> {
  const map = await buildScopeMap(guestId, params, now, academicViewer)
  if (!map) return { ok: false, code: 'SCOPE_NOT_FOUND' }
  const scopeKey = map.domain === 'EXAM'
    ? (map as KnowledgeMapDTO).selectedExam!.slug
    : (map as AcademicKnowledgeMapDTO).selectedCourse!.slug

  const rows = (await db.documentTopicMapping.findMany({
    where: { guestId, domain: params.domain, scopeKey },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: MAX_MAPPING_PAGE + 1,
  })) as unknown as MappingRow[]
  const truncated = rows.length > MAX_MAPPING_PAGE
  const page = truncated ? rows.slice(0, MAX_MAPPING_PAGE) : rows

  // Deterministic staleness finalization on the fetched page (bounded writes).
  const staleNow = await finalizeStaleness(page, now)
  const staleById = new Map(staleNow.map(r => [r.id, r]))
  const effectiveRows = page.map(r => staleById.get(r.id) ?? r)

  // Freshness facts for the DTOs (documents + current target resolution).
  const freshness = await freshnessFor(effectiveRows)
  const targetCache = new Map<string, ResolvedTarget | null>()
  const resolveCached = async (domain: string, nodeId: string): Promise<ResolvedTarget | null> => {
    const key = `${domain}:${nodeId}`
    if (!targetCache.has(key)) targetCache.set(key, await resolveMappingTarget(domain as 'EXAM' | 'ACADEMIC', nodeId))
    return targetCache.get(key) ?? null
  }

  const mappings: DocumentMappingDTO[] = []
  for (const row of effectiveRows) {
    const f = freshness.get(row.id)
    const target = await resolveCached(row.domain, row.nodeId)
    const isStale = row.status === 'STALE'
    mappings.push(
      mappingRowToDTO(row, {
        documentContentMatches: f
          ? f.documentExists
            ? f.documentContentHashNow === row.documentContentHash
            : null
          : null,
        // For stale rows the DTO reports the detection already persisted; the
        // resolved flag still reflects the catalogue honestly.
        targetResolved: isStale ? target !== null && target.refId === row.targetRefId : target !== null,
        targetChainLabel: target ? target.chainLabel : null,
      }),
    )
  }

  const liveRows = effectiveRows.filter(r => isLiveMappingStatus(r.status))
  const mappedNodeIds = new Set(liveRows.map(r => r.nodeId))
  const tree = map.domain === 'EXAM' ? (map as KnowledgeMapDTO).tree : (map as AcademicKnowledgeMapDTO).tree
  const topics: GraphTopicNodeDTO[] = collectTopicStates(tree)
  const unmapped: UnmappedConceptDTO[] = []
  for (const t of topics) {
    if (mappedNodeIds.has(t.nodeId)) continue
    const target = await resolveCached(params.domain, t.nodeId)
    unmapped.push({
      nodeId: t.nodeId,
      refId: t.refId,
      label: t.label,
      chainLabel: target ? target.chainLabel : t.label,
    })
    if (unmapped.length >= 12) break
  }

  const distinctDocs = new Set(effectiveRows.filter(r => r.status !== 'REJECTED' && r.status !== 'REVOKED').map(r => r.documentId))

  const response: DocumentMappingsResponseDTO = {
    schemaVersion: DOCUMENT_MAPPING_SCHEMA_VERSION,
    domain: params.domain,
    scopeKey,
    scopeLabel: scopeLabelOf(map, scopeKey),
    mappings,
    mappingsTruncated: truncated,
    review: {
      suggestionsAwaiting: mappings.filter(m => m.status === 'SUGGESTED').length,
      staleNeedingReview: mappings.filter(m => m.status === 'STALE').length,
      curatorVerified: mappings.filter(m => m.status === 'CURATOR_VERIFIED').length,
      ownerConfirmed: mappings.filter(m => m.status === 'OWNER_CONFIRMED').length,
    },
    unmappedConcepts: unmapped,
    unmappedConceptsTotal: Math.max(0, topics.length - mappedNodeIds.size),
    unmappedConceptsTruncated: unmapped.length >= 12 && topics.length - mappedNodeIds.size > unmapped.length,
    mappedDocuments: distinctDocs.size,
    documentsWithMappingsTruncated: truncated,
    semantics: DOCUMENT_MAPPING_SEMANTICS,
    exams:
      map.domain === 'EXAM'
        ? ((map as KnowledgeMapDTO).exams ?? []).map((e: GraphExamSummaryDTO) => ({ slug: e.slug, name: e.name }))
        : null,
    courses:
      map.domain === 'ACADEMIC'
        ? ((map as AcademicKnowledgeMapDTO).courses ?? []).map((c: AcademicCourseSummaryDTO) => ({ slug: c.slug, title: c.title }))
        : null,
  }
  return { ok: true, response }
}

// ─── CREATE (owner-proposed) ──────────────────────────────────────────────────

export interface CreateMappingInput {
  documentId: string
  nodeId: string
  evidenceKind: DocumentMappingEvidenceKind
  pages?: number[] | null
  locator?: string | null
  note?: string | null
}

export type CreateMappingResult =
  | { ok: true; mapping: DocumentMappingDTO }
  | { ok: false; code: 'DOCUMENT_NOT_FOUND' | 'NODE_NOT_FOUND' | 'NODE_NOT_TOPIC' | 'DUPLICATE_LIVE' | 'INVALID_EVIDENCE'; message: string }

/**
 * Owner-proposed mapping — born OWNER_CONFIRMED (the creation IS the owner's
 * assertion, recorded as such; it is still NOT a curator verification).
 */
export async function createDocumentMapping(
  guestId: string,
  input: CreateMappingInput,
  now = new Date(),
): Promise<CreateMappingResult> {
  const doc = await db.studyDocument.findFirst({ where: { id: input.documentId, guestId } })
  if (!doc) return { ok: false, code: 'DOCUMENT_NOT_FOUND', message: 'No such study material in your library.' }
  const domain: 'EXAM' | 'ACADEMIC' = input.nodeId.startsWith('academic:') ? 'ACADEMIC' : 'EXAM'
  if (!isTopicDepthNodeId(domain, input.nodeId)) {
    return { ok: false, code: 'NODE_NOT_TOPIC', message: 'Mappings target curriculum topics, not branch nodes.' }
  }
  const target = await resolveMappingTarget(domain, input.nodeId)
  if (!target) return { ok: false, code: 'NODE_NOT_FOUND', message: 'This concept does not exist in the curriculum.' }

  const existing = await db.documentTopicMapping.findFirst({
    where: { guestId, documentId: input.documentId, nodeId: input.nodeId, status: { in: [...LIVE_MAPPING_STATUSES] } },
  })
  if (existing) {
    return { ok: false, code: 'DUPLICATE_LIVE', message: 'A mapping between this material and this concept is already recorded.' }
  }

  const pages = normalizeEvidencePages(input.pages ?? null)
  const digestSource = pages && doc.extractionJson ? await supportingTextForPages(doc.extractionJson, pages) : null
  const created = (await db.documentTopicMapping.create({
    data: {
      guestId,
      domain,
      documentId: doc.id,
      documentTitle: doc.title,
      documentContentHash: doc.contentHash,
      nodeId: input.nodeId,
      targetRefId: target.refId,
      targetLabel: target.label,
      scopeKey: target.scopeKey,
      scopeLabel: target.scopeLabel,
      status: initialStatusFor('OWNER'),
      origin: 'OWNER',
      suggestedBy: null,
      originNote: clampNote(input.note ?? null),
      evidenceKind: input.evidenceKind,
      evidencePagesJson: pages ? JSON.stringify(pages) : null,
      evidenceLocator: clampLocator(input.locator ?? null),
      evidenceTextDigest: evidenceTextDigest(digestSource),
      confirmedAt: now,
      confirmedByStudentId: await claimedStudentIdFor(guestId),
      activeKey: liveActiveKey(guestId, doc.id, input.nodeId),
    },
  })) as unknown as MappingRow
  return { ok: true, mapping: mappingRowToDTO(created, { documentContentMatches: true, targetResolved: true, targetChainLabel: target.chainLabel }) }
}

/** Bounded supporting text from the document's extraction JSON for the given pages. */
async function supportingTextForPages(extractionJson: string, pages: number[]): Promise<string | null> {
  const extraction = safeParse<Array<{ page?: number; text?: string }>>(extractionJson, [])
  if (!Array.isArray(extraction) || extraction.length === 0) return null
  const wanted = new Set(pages)
  const parts: string[] = []
  let size = 0
  for (const pageRow of extraction) {
    if (typeof pageRow.page !== 'number' || !wanted.has(pageRow.page) || typeof pageRow.text !== 'string') continue
    parts.push(pageRow.text)
    size += pageRow.text.length
    if (size >= 4000) break
  }
  if (parts.length === 0) return null
  return parts.join('\n').slice(0, 4000)
}

// ─── SUGGEST (deterministic, explicitly unverified) ───────────────────────────

export type SuggestMappingsResult =
  | { ok: true; response: SuggestDocumentMappingsResponseDTO }
  | { ok: false; code: 'DOCUMENT_NOT_FOUND' | 'DOCUMENT_NOT_READY' | 'NO_CATALOGUE'; message: string }

interface CandidateCatalogueRow {
  refId: string
  label: string
  nodeId: string
}

/**
 * Deterministic suggestions from the document's EXISTING analysis: analysed
 * topic labels are matched against the real catalogue with the pure engine's
 * scorer. Every created row is SUGGESTED with origin RIISHE_SUGGESTION — a
 * suggestion is never a verified mapping and never confirms itself.
 */
export async function suggestDocumentMappings(
  guestId: string,
  documentId: string,
  domain: 'EXAM' | 'ACADEMIC',
  now = new Date(),
): Promise<SuggestMappingsResult> {
  const doc = await db.studyDocument.findFirst({ where: { id: documentId, guestId } })
  if (!doc) return { ok: false, code: 'DOCUMENT_NOT_FOUND', message: 'No such study material in your library.' }
  if (doc.status !== 'READY' || !doc.analysisJson) {
    return { ok: false, code: 'DOCUMENT_NOT_READY', message: 'This material has not finished analysis yet — suggestions need the analysis.' }
  }
  const analysis = safeParse<{ topics?: SuggestionSourceTopic[] }>(doc.analysisJson, {})
  const topics = (Array.isArray(analysis?.topics) ? analysis.topics : []).slice(0, MAX_ANALYSED_TOPICS_CONSIDERED)
  if (topics.length === 0) {
    return { ok: false, code: 'DOCUMENT_NOT_READY', message: 'The analysis produced no study topics to match against the curriculum.' }
  }

  // Bounded candidate search: exact-ish name containment first, then token
  // widening — always take-bounded, and the pure engine scores afterwards.
  const candidateCache = new Map<string, CandidateCatalogueRow[]>()
  const searchCatalogue = async (name: string): Promise<CandidateCatalogueRow[]> => {
    if (candidateCache.has(name)) return candidateCache.get(name)!
    const rows =
      domain === 'EXAM'
        ? await db.topic.findMany({
            where: { name: { contains: name.slice(0, 60) } },
            select: {
              id: true,
              name: true,
              slug: true,
              unit: {
                select: {
                  slug: true,
                  subject: {
                    select: {
                      slug: true,
                      stage: { select: { slug: true, exam: { select: { slug: true } } } },
                    },
                  },
                },
              },
            },
            take: MAX_CANDIDATES_PER_TOPIC * 4,
          })
        : await db.academicTopic.findMany({
            where: { title: { contains: name.slice(0, 60) } },
            select: {
              id: true,
              title: true,
              unit: {
                select: {
                  id: true,
                  paper: {
                    select: {
                      id: true,
                      semester: { select: { semesterNumber: true, course: { select: { slug: true } } } },
                    },
                  },
                },
              },
            },
            take: MAX_CANDIDATES_PER_TOPIC * 4,
          })
    const mapped: CandidateCatalogueRow[] = []
    for (const r of rows) {
      if (domain === 'EXAM') {
        const row = r as {
          id: string
          name: string
          slug: string
          unit: { slug: string; subject: { slug: string; stage: { slug: string; exam: { slug: string } } } }
        }
        const nodeId = buildExamTopicNodeId({
          exam: row.unit.subject.stage.exam.slug,
          stage: row.unit.subject.stage.slug,
          subject: row.unit.subject.slug,
          unit: row.unit.slug,
          topic: row.slug,
        })
        if (nodeId) mapped.push({ refId: row.id, label: row.name, nodeId })
      } else {
        const row = r as {
          id: string
          title: string
          unit: { id: string; paper: { id: string; semester: { semesterNumber: number; course: { slug: string } } } }
        }
        const nodeId = buildAcademicTopicNodeId({
          course: row.unit.paper.semester.course.slug,
          semester: row.unit.paper.semester.semesterNumber.toString(),
          paper: row.unit.paper.id,
          unit: row.unit.id,
          topic: row.id,
        })
        if (nodeId) mapped.push({ refId: row.id, label: row.title, nodeId })
      }
    }
    candidateCache.set(name, mapped)
    return mapped
  }

  // Pairs this document already has a row for (ANY status) are never re-suggested.
  const existingRows = (await db.documentTopicMapping.findMany({
    where: { guestId, documentId },
    select: { nodeId: true, status: true },
  })) as unknown as Array<{ nodeId: string; status: string }>
  const existingNodeIds = new Set(existingRows.map(r => r.nodeId))
  let skippedExistingPairs = 0

  const unmatchedTopics: string[] = []
  const chosen = new Map<string, { candidate: CandidateCatalogueRow; source: SuggestionSourceTopic; pages: number[] | null; locator: string | null }>()

  for (const topic of topics) {
    const direct = await searchCatalogue(topic.name)
    // Widen with the strongest subtopic when the section title found nothing.
    let candidates = rankCandidates(topic, direct)
    if (candidates.length === 0) {
      const widest = (topic.subtopics ?? []).slice().sort((a, b) => b.length - a.length)[0]
      if (widest) {
        const widened = await searchCatalogue(widest)
        candidates = rankCandidates({ ...topic, name: widest }, widened)
      }
    }
    if (candidates.length === 0) {
      unmatchedTopics.push(topic.name)
      continue
    }
    const pages =
      topic.pageVerified !== false && Array.isArray(topic.pages) && topic.pages.length > 0
        ? normalizeEvidencePages(topic.pages)
        : null
    const locator = topic.id ? `analysis-topic:${topic.id}` : clampLocator(topic.name)
    for (const candidate of candidates) {
      if (chosen.size >= MAX_SUGGESTIONS_PER_RUN) break
      if (existingNodeIds.has(candidate.nodeId)) {
        skippedExistingPairs += 1
        continue
      }
      if (!chosen.has(candidate.nodeId)) {
        chosen.set(candidate.nodeId, { candidate, source: topic, pages, locator })
      }
    }
    if (chosen.size >= MAX_SUGGESTIONS_PER_RUN) break
  }

  const created: DocumentMappingDTO[] = []
  for (const { candidate, source, pages, locator } of chosen.values()) {
    const target = await resolveMappingTarget(domain, candidate.nodeId)
    if (!target) continue // catalogue moved since the search — honest skip
    const digestSource = pages && doc.extractionJson ? await supportingTextForPages(doc.extractionJson, pages) : null
    const row = (await db.documentTopicMapping.create({
      data: {
        guestId,
        domain,
        documentId: doc.id,
        documentTitle: doc.title,
        documentContentHash: doc.contentHash,
        nodeId: candidate.nodeId,
        targetRefId: target.refId,
        targetLabel: target.label,
        scopeKey: target.scopeKey,
        scopeLabel: target.scopeLabel,
        status: 'SUGGESTED',
        origin: 'RIISHE_SUGGESTION',
        suggestedBy: SUGGESTION_PROVENANCE,
        originNote: SUGGESTION_NOTE,
        evidenceKind: pages ? 'PAGE' : 'DOCUMENT',
        evidencePagesJson: pages ? JSON.stringify(pages) : null,
        evidenceLocator: locator,
        evidenceTextDigest: evidenceTextDigest(digestSource),
        activeKey: liveActiveKey(guestId, doc.id, candidate.nodeId),
      },
    })) as unknown as MappingRow
    created.push(
      mappingRowToDTO(row, { documentContentMatches: true, targetResolved: true, targetChainLabel: target.chainLabel }),
    )
  }

  return {
    ok: true,
    response: {
      schemaVersion: DOCUMENT_MAPPING_SCHEMA_VERSION,
      documentId: doc.id,
      documentTitle: doc.title,
      domain,
      created,
      unmatchedTopics,
      skippedExistingPairs,
      suggestedBy: SUGGESTION_PROVENANCE,
      note: SUGGESTION_NOTE,
    },
  }
}

// ─── Lifecycle: confirm / verify / reject / revoke / remap ────────────────────

export type MappingMutationResult =
  | { ok: true; mapping: DocumentMappingDTO; staleDetected?: DocumentMappingStaleReason }
  | {
      ok: false
      code: 'NOT_FOUND' | 'NOT_LIVE' | 'MAPPING_STALE' | 'ILLEGAL_TRANSITION' | 'REMAPPED_TARGET_INVALID' | 'DUPLICATE_LIVE'
      message: string
      staleReason?: DocumentMappingStaleReason
    }

/**
 * Freshness re-check before a human transition. A stale mapping cannot be
 * confirmed or verified — remap is the remedy. When staleness is detected
 * here it is persisted immediately (deterministic detection), so the refusal
 * is reflected in the stored history too.
 */
async function freshnessRefusal(
  row: MappingRow,
  now: Date,
): Promise<{ staleReason: DocumentMappingStaleReason; copy: string } | null> {
  const f = (await freshnessFor([row])).get(row.id)
  if (!f) return null
  const reason = stalenessOf({
    documentExists: f.documentExists,
    documentContentHashNow: f.documentContentHashNow,
    documentContentHashAtMapping: row.documentContentHash,
    targetResolvedNow: f.targetResolvedNow,
    targetRefIdNow: f.targetRefIdNow,
    targetRefIdAtMapping: row.targetRefId,
  })
  if (!reason) return null
  await db.documentTopicMapping.update({
    where: { id: row.id },
    data: { status: 'STALE', staleReason: reason, staleFormerStatus: row.status, staleCheckedAt: now, activeKey: null },
  })
  return { staleReason: reason, copy: `${STALE_REASON_COPY[reason]} Remap the mapping with fresh evidence instead.` }
}

function dtoFor(row: MappingRow, target: ResolvedTarget | null, documentContentMatches: boolean | null): DocumentMappingDTO {
  return mappingRowToDTO(row, {
    documentContentMatches,
    targetResolved: target !== null,
    targetChainLabel: target ? target.chainLabel : null,
  })
}

/** Owner confirmation of a suggestion — the recorded assertion of the learner. */
export async function confirmDocumentMapping(
  guestId: string,
  mappingId: string,
  now = new Date(),
): Promise<MappingMutationResult> {
  const row = (await db.documentTopicMapping.findFirst({ where: { id: mappingId, guestId } })) as unknown as MappingRow | null
  if (!row) return { ok: false, code: 'NOT_FOUND', message: 'No such mapping.' }
  if (row.status !== 'SUGGESTED') {
    return { ok: false, code: 'NOT_LIVE', message: 'Only a suggested mapping awaits confirmation. Revoked, rejected and stale mappings need remapping or nothing.' }
  }
  const stale = await freshnessRefusal(row, now)
  if (stale) return { ok: false, code: 'MAPPING_STALE', message: stale.copy, staleReason: stale.staleReason }
  if (!canTransition('SUGGESTED', 'OWNER', 'OWNER_CONFIRMED')) {
    return { ok: false, code: 'ILLEGAL_TRANSITION', message: transitionRefusal('SUGGESTED', 'OWNER', 'OWNER_CONFIRMED') }
  }
  const updated = (await db.documentTopicMapping.update({
    where: { id: row.id },
    data: { status: 'OWNER_CONFIRMED', confirmedAt: now, confirmedByStudentId: await claimedStudentIdFor(guestId) },
  })) as unknown as MappingRow
  const target = await resolveMappingTarget(row.domain as 'EXAM' | 'ACADEMIC', row.nodeId)
  return { ok: true, mapping: dtoFor(updated, target, true) }
}

/**
 * Curator verification — a separate recorded act by an authorized curator.
 * The route layer enforces the session + role (PYQ_CURATOR/ADMIN); the service
 * records who verified and when. Curators act on any learner's mapping; the
 * mapping facts (never document bytes) are all this layer exposes.
 */
export async function verifyDocumentMapping(
  curatorStudentId: string,
  mappingId: string,
  now = new Date(),
): Promise<MappingMutationResult> {
  const row = (await db.documentTopicMapping.findUnique({ where: { id: mappingId } })) as unknown as MappingRow | null
  if (!row) return { ok: false, code: 'NOT_FOUND', message: 'No such mapping.' }
  if (row.status !== 'SUGGESTED' && row.status !== 'OWNER_CONFIRMED') {
    return {
      ok: false,
      code: 'NOT_LIVE',
      message: 'Only a suggested or owner-confirmed mapping can be verified. Rejected, revoked and stale mappings are history.',
    }
  }
  const stale = await freshnessRefusal(row, now)
  if (stale) return { ok: false, code: 'MAPPING_STALE', message: stale.copy, staleReason: stale.staleReason }
  const from = row.status as DocumentMappingStatus
  if (!canTransition(from, 'CURATOR', 'CURATOR_VERIFIED')) {
    return { ok: false, code: 'ILLEGAL_TRANSITION', message: transitionRefusal(from, 'CURATOR', 'CURATOR_VERIFIED') }
  }
  const updated = (await db.documentTopicMapping.update({
    where: { id: row.id },
    data: { status: 'CURATOR_VERIFIED', verifiedAt: now, verifiedByStudentId: curatorStudentId },
  })) as unknown as MappingRow
  const target = await resolveMappingTarget(row.domain as 'EXAM' | 'ACADEMIC', row.nodeId)
  return { ok: true, mapping: dtoFor(updated, target, true) }
}

/** Owner rejection of a suggestion — terminal, honest, reversible only by a fresh explicit proposal. */
export async function rejectDocumentMapping(
  guestId: string,
  mappingId: string,
  reason: string | null,
  now = new Date(),
): Promise<MappingMutationResult> {
  const row = (await db.documentTopicMapping.findFirst({ where: { id: mappingId, guestId } })) as unknown as MappingRow | null
  if (!row) return { ok: false, code: 'NOT_FOUND', message: 'No such mapping.' }
  if (row.status !== 'SUGGESTED') {
    return {
      ok: false,
      code: 'NOT_LIVE',
      message:
        row.status === 'OWNER_CONFIRMED' || row.status === 'CURATOR_VERIFIED'
          ? 'A confirmed or verified mapping is withdrawn by revoking it, not by rejecting it.'
          : 'Only a suggested mapping can be rejected.',
    }
  }
  if (!canTransition('SUGGESTED', 'OWNER', 'REJECTED')) {
    return { ok: false, code: 'ILLEGAL_TRANSITION', message: transitionRefusal('SUGGESTED', 'OWNER', 'REJECTED') }
  }
  const updated = (await db.documentTopicMapping.update({
    where: { id: row.id },
    data: { status: 'REJECTED', rejectedAt: now, rejectReason: clampNote(reason), activeKey: null },
  })) as unknown as MappingRow
  const target = await resolveMappingTarget(row.domain as 'EXAM' | 'ACADEMIC', row.nodeId)
  return { ok: true, mapping: dtoFor(updated, target, true) }
}

/** Owner revocation of a live mapping — lifecycle only; nothing is rewritten. */
export async function revokeDocumentMapping(
  guestId: string,
  mappingId: string,
  reason: string | null,
  now = new Date(),
  actorStudentId?: string | null,
): Promise<MappingMutationResult> {
  const row = (await db.documentTopicMapping.findFirst({ where: { id: mappingId, guestId } })) as unknown as MappingRow | null
  if (!row) return { ok: false, code: 'NOT_FOUND', message: 'No such mapping.' }
  if (!isLiveMappingStatus(row.status)) {
    return {
      ok: false,
      code: 'NOT_LIVE',
      message:
        row.status === 'STALE'
          ? 'A stale mapping is already withdrawn from active use — remap it with fresh evidence instead of revoking it.'
          : 'This mapping is already history.',
    }
  }
  const from = row.status as DocumentMappingStatus
  if (!canTransition(from, 'OWNER', 'REVOKED')) {
    return { ok: false, code: 'ILLEGAL_TRANSITION', message: transitionRefusal(from, 'OWNER', 'REVOKED') }
  }
  const updated = (await db.documentTopicMapping.update({
    where: { id: row.id },
    data: { status: 'REVOKED', revokedAt: now, revokedReason: clampNote(reason), revokedByStudentId: actorStudentId ?? null, activeKey: null },
  })) as unknown as MappingRow
  const target = await resolveMappingTarget(row.domain as 'EXAM' | 'ACADEMIC', row.nodeId)
  return { ok: true, mapping: dtoFor(updated, target, true) }
}

export interface RemapMappingInput {
  nodeId: string
  evidenceKind: DocumentMappingEvidenceKind
  pages?: number[] | null
  locator?: string | null
  note?: string | null
}

/**
 * Remapping is supersession, never mutation: a NEW mapping with fresh anchors
 * and evidence is created (owner-confirmed — the remap IS the owner's new
 * assertion, linked to the old row via supersedesMappingId), and a LIVE old
 * row is revoked with reason REMAPPED in the same transaction. A STALE old row
 * keeps its stale status and history. Stale mappings are the primary input —
 * remap is the designed remedy for staleness.
 */
export async function remapDocumentMapping(
  guestId: string,
  mappingId: string,
  input: RemapMappingInput,
  now = new Date(),
): Promise<MappingMutationResult> {
  const row = (await db.documentTopicMapping.findFirst({ where: { id: mappingId, guestId } })) as unknown as MappingRow | null
  if (!row) return { ok: false, code: 'NOT_FOUND', message: 'No such mapping.' }
  if (!isLiveMappingStatus(row.status) && row.status !== 'STALE') {
    return { ok: false, code: 'NOT_LIVE', message: 'Only a live or stale mapping can be remapped. Rejected and revoked mappings are history.' }
  }
  const doc = await db.studyDocument.findFirst({ where: { id: row.documentId, guestId } })
  if (!doc) return { ok: false, code: 'NOT_FOUND', message: 'The source document no longer exists — remapping needs the material.' }
  const domain: 'EXAM' | 'ACADEMIC' = input.nodeId.startsWith('academic:') ? 'ACADEMIC' : 'EXAM'
  if (!isTopicDepthNodeId(domain, input.nodeId)) {
    return { ok: false, code: 'REMAPPED_TARGET_INVALID', message: 'Mappings target curriculum topics, not branch nodes.' }
  }
  const target = await resolveMappingTarget(domain, input.nodeId)
  if (!target) return { ok: false, code: 'REMAPPED_TARGET_INVALID', message: 'The new concept does not exist in the curriculum.' }
  const duplicate = await db.documentTopicMapping.findFirst({
    where: { guestId, documentId: row.documentId, nodeId: input.nodeId, status: { in: [...LIVE_MAPPING_STATUSES] } },
  })
  if (duplicate && duplicate.id !== row.id) {
    return { ok: false, code: 'DUPLICATE_LIVE', message: 'A live mapping between this material and the new concept already exists.' }
  }

  const pages = normalizeEvidencePages(input.pages ?? null)
  const digestSource = pages && doc.extractionJson ? await supportingTextForPages(doc.extractionJson, pages) : null

  const created = (await db.$transaction(async (tx) => {
    if (isLiveMappingStatus(row.status)) {
      await tx.documentTopicMapping.update({
        where: { id: row.id },
        data: {
          status: 'REVOKED',
          revokedAt: now,
          revokedReason: 'REMAPPED',
          revokedByStudentId: await claimedStudentIdFor(guestId),
          activeKey: null,
        },
      })
    }
    return tx.documentTopicMapping.create({
      data: {
        guestId,
        domain,
        documentId: doc.id,
        documentTitle: doc.title,
        documentContentHash: doc.contentHash,
        nodeId: input.nodeId,
        targetRefId: target.refId,
        targetLabel: target.label,
        scopeKey: target.scopeKey,
        scopeLabel: target.scopeLabel,
        status: 'OWNER_CONFIRMED',
        origin: 'OWNER',
        suggestedBy: null,
        originNote: clampNote(input.note ?? null),
        evidenceKind: input.evidenceKind,
        evidencePagesJson: pages ? JSON.stringify(pages) : null,
        evidenceLocator: clampLocator(input.locator ?? null),
        evidenceTextDigest: evidenceTextDigest(digestSource),
        confirmedAt: now,
        confirmedByStudentId: await claimedStudentIdFor(guestId),
        supersedesMappingId: row.id,
        activeKey: liveActiveKey(guestId, doc.id, input.nodeId),
      },
    })
  })) as unknown as MappingRow

  return { ok: true, mapping: dtoFor(created, target, true) }
}

// ─── Document-deletion hook (called from the materials delete transaction) ────

const MAX_MAPPINGS_PER_DOCUMENT_FINALIZE = 200

/**
 * Mark every live mapping of a deleted document STALE (DOCUMENT_DELETED),
 * preserving its former status. Runs INSIDE the deletion transaction so no
 * concurrent write can resurrect a live key for a document that no longer
 * exists. Returns the number of transitions for the deletion receipt.
 */
export async function markMappingsStaleForDocumentTx(
  tx: Pick<typeof db, 'documentTopicMapping'>,
  documentId: string,
  now: Date,
): Promise<number> {
  const rows = (await tx.documentTopicMapping.findMany({
    where: { documentId, status: { in: [...LIVE_MAPPING_STATUSES] } },
    select: { id: true, status: true },
    take: MAX_MAPPINGS_PER_DOCUMENT_FINALIZE,
  })) as unknown as Array<{ id: string; status: string }>
  let count = 0
  for (const row of rows) {
    await tx.documentTopicMapping.update({
      where: { id: row.id },
      data: { status: 'STALE', staleReason: 'DOCUMENT_DELETED', staleFormerStatus: row.status, staleCheckedAt: now, activeKey: null },
    })
    count += 1
  }
  return count
}

// ─── Per-document list (RIISHE workspace panel) ───────────────────────────────

export type MappingsForDocumentResult =
  | { ok: true; response: DocumentMappingsForDocumentResponseDTO }
  | { ok: false; code: 'DOCUMENT_NOT_FOUND' }

/**
 * Every mapping of ONE owned document (both domains), with the same
 * deterministic staleness finalization as the scope list. Cross-learner
 * isolation is structural: the document must belong to the caller.
 */
export async function listMappingsForDocument(
  guestId: string,
  documentId: string,
  now = new Date(),
): Promise<MappingsForDocumentResult> {
  const doc = await db.studyDocument.findFirst({
    where: { id: documentId, guestId },
    select: { id: true, title: true, status: true },
  })
  if (!doc) return { ok: false, code: 'DOCUMENT_NOT_FOUND' }

  const rows = (await db.documentTopicMapping.findMany({
    where: { guestId, documentId },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: MAX_MAPPING_PAGE + 1,
  })) as unknown as MappingRow[]
  const truncated = rows.length > MAX_MAPPING_PAGE
  const page = truncated ? rows.slice(0, MAX_MAPPING_PAGE) : rows

  const staleNow = await finalizeStaleness(page, now)
  const staleById = new Map(staleNow.map(r => [r.id, r]))
  const effectiveRows = page.map(r => staleById.get(r.id) ?? r)

  const freshness = await freshnessFor(effectiveRows)
  const mappings: DocumentMappingDTO[] = []
  for (const row of effectiveRows) {
    const f = freshness.get(row.id)
    const target = await resolveMappingTarget(row.domain as 'EXAM' | 'ACADEMIC', row.nodeId)
    mappings.push(
      mappingRowToDTO(row, {
        documentContentMatches: f
          ? f.documentExists
            ? f.documentContentHashNow === row.documentContentHash
            : null
          : null,
        targetResolved: row.status === 'STALE' ? target !== null && target.refId === row.targetRefId : target !== null,
        targetChainLabel: target ? target.chainLabel : null,
      }),
    )
  }

  return {
    ok: true,
    response: {
      schemaVersion: DOCUMENT_MAPPING_SCHEMA_VERSION,
      documentId: doc.id,
      documentTitle: doc.title,
      documentStatus: doc.status,
      mappings,
      mappingsTruncated: truncated,
      review: {
        suggestionsAwaiting: mappings.filter(m => m.status === 'SUGGESTED').length,
        staleNeedingReview: mappings.filter(m => m.status === 'STALE').length,
        curatorVerified: mappings.filter(m => m.status === 'CURATOR_VERIFIED').length,
        ownerConfirmed: mappings.filter(m => m.status === 'OWNER_CONFIRMED').length,
      },
      semantics: DOCUMENT_MAPPING_SEMANTICS,
    },
  }
}
