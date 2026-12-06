// ─── RIISHE Personal Learning Intelligence — pure mapping engine ──────────────
// (RIISHE-PERSONAL-LEARNING-INTELLIGENCE-1)
//
// DB-free, time-free, LLM-free. Every rule the mapping layer enforces lives
// here so it is unit-testable in isolation:
//   • the transition legality matrix (a suggestion can NEVER verify itself;
//     an owner assertion is never a curator verification),
//   • the deterministic staleness detector (content-hash + target-refId
//     anchors),
//   • the single-live-pair activeKey construction,
//   • the bounded evidence digest,
//   • the deterministic suggestion matcher (token overlap between the
//     document's existing RIISHE analysis topics and the real catalogue).

import { createHash } from 'crypto'
import { buildAcademicNodeId, buildExamNodeId } from './graph'
import type {
  DocumentMappingEvidenceKind,
  DocumentMappingOrigin,
  DocumentMappingStaleReason,
  DocumentMappingStatus,
} from './document-mapping-dto'

// ─── Transition matrix ────────────────────────────────────────────────────────

export type MappingActor = 'OWNER' | 'CURATOR' | 'SYSTEM'

/**
 * Every legal status transition. SYSTEM is the only actor that can mark a
 * mapping STALE — staleness is detection, never a human verdict. Only CURATOR
 * can produce CURATOR_VERIFIED. A REJECTED row is terminal: the explicit paths
 * forward are a fresh owner proposal or a remap, never a silent resurrection.
 */
const LEGAL_TRANSITIONS: Record<DocumentMappingStatus, Partial<Record<MappingActor, DocumentMappingStatus[]>>> = {
  SUGGESTED: {
    OWNER: ['OWNER_CONFIRMED', 'REJECTED', 'REVOKED'],
    CURATOR: ['CURATOR_VERIFIED'],
  },
  OWNER_CONFIRMED: {
    OWNER: ['REVOKED'],
    CURATOR: ['CURATOR_VERIFIED'],
  },
  CURATOR_VERIFIED: {
    OWNER: ['REVOKED'],
    CURATOR: ['REVOKED'],
  },
  REJECTED: {},
  REVOKED: {},
  STALE: {},
}

export function canTransition(
  from: DocumentMappingStatus,
  actor: MappingActor,
  to: DocumentMappingStatus,
): boolean {
  return (LEGAL_TRANSITIONS[from]?.[actor] ?? []).includes(to)
}

/** The honest refusal reason when a transition is illegal. */
export function transitionRefusal(
  from: DocumentMappingStatus,
  actor: MappingActor,
  to: DocumentMappingStatus,
): string {
  if (actor === 'SYSTEM' && to !== 'STALE') {
    return 'The system may only mark a mapping stale — every other change needs a human act.'
  }
  if (to === 'CURATOR_VERIFIED') {
    return 'Only an authorized curator can verify a mapping — an owner assertion is never a verification.'
  }
  if (from === 'REJECTED' || from === 'REVOKED' || from === 'STALE') {
    return `A ${from.toLowerCase()} mapping is history — create a fresh mapping or remap explicitly instead of reinterpreting it.`
  }
  if (from === 'SUGGESTED' && actor === 'OWNER' && to === 'CURATOR_VERIFIED') {
    return 'Only an authorized curator can verify a mapping.'
  }
  return 'This change does not fit the mapping state model.'
}

// ─── Staleness detection ──────────────────────────────────────────────────────

export interface StalenessInputs {
  /** null = the document row no longer exists. */
  documentExists: boolean
  documentContentHashNow: string | null
  documentContentHashAtMapping: string
  targetResolvedNow: boolean
  targetRefIdNow: string | null
  targetRefIdAtMapping: string
}

/**
 * Deterministic staleness. Order matters and is part of the contract: the
 * document anchors are checked before the curriculum anchors so the reported
 * reason names the FIRST thing that actually changed.
 */
export function stalenessOf(inputs: StalenessInputs): DocumentMappingStaleReason | null {
  if (!inputs.documentExists) return 'DOCUMENT_DELETED'
  if (inputs.documentContentHashNow !== inputs.documentContentHashAtMapping) return 'DOCUMENT_CONTENT_CHANGED'
  if (!inputs.targetResolvedNow || inputs.targetRefIdNow === null) return 'TARGET_UNRESOLVED'
  if (inputs.targetRefIdNow !== inputs.targetRefIdAtMapping) return 'TARGET_CHANGED'
  return null
}

export const STALE_REASON_COPY: Record<DocumentMappingStaleReason, string> = {
  DOCUMENT_DELETED: 'The source document was deleted.',
  DOCUMENT_CONTENT_CHANGED:
    'The source document changed after the mapping was recorded (different content).',
  TARGET_UNRESOLVED: 'The mapped curriculum concept no longer resolves in the catalogue.',
  TARGET_CHANGED: 'The node now resolves to a different curriculum concept.',
}

// ─── Live-pair uniqueness key ─────────────────────────────────────────────────

/**
 * At most one LIVE mapping per (owner, document, target). Null for terminal
 * and stale rows so history accumulates without bound-check ambiguity (the
 * LearningProof pattern).
 */
export function liveActiveKey(guestId: string, documentId: string, nodeId: string): string {
  return `${guestId}:${documentId}:${nodeId}`
}

// ─── Evidence digest ──────────────────────────────────────────────────────────

/** The supporting excerpt is bounded before hashing — provenance, not storage. */
export const EVIDENCE_DIGEST_MAX_CHARS = 4000

export function evidenceTextDigest(text: string | null | undefined): string | null {
  if (!text || text.trim().length === 0) return null
  return createHash('sha256').update(text.slice(0, EVIDENCE_DIGEST_MAX_CHARS), 'utf8').digest('hex')
}

// ─── Suggestion matching (deterministic) ──────────────────────────────────────

/**
 * The suggestion provenance string recorded on every engine-created row.
 * A suggestion is EXPLICITLY UNVERIFIED — the note travels with the row and
 * the DTO so no surface can mistake it for a verified mapping.
 */
export const SUGGESTION_PROVENANCE = 'RIISHE_TOPIC_LABEL_MATCH'
export const SUGGESTION_NOTE =
  'Proposed by RIISHE from the analysis of your document. Unverified — it becomes a mapping only after you confirm it or a curator verifies it.'

export const MAX_SUGGESTIONS_PER_RUN = 8
export const MAX_CANDIDATES_PER_TOPIC = 5
export const MAX_ANALYSED_TOPICS_CONSIDERED = 10

export interface SuggestionCandidate {
  refId: string
  label: string
  nodeId: string
  score: number
  matchedOn: string
}

export interface SuggestionSourceTopic {
  name: string
  subtopics?: string[]
  aliases?: string[]
  pages?: number[]
  id?: string | null
  pageVerified?: boolean
}

/** Tokenizer shared by matching and scoring — lowercase word tokens. */
export function tokenizeLabel(raw: string): string[] {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(t => t.length > 1)
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0
  let inter = 0
  for (const t of a) if (b.has(t)) inter += 1
  return inter / (a.size + b.size - inter)
}

/** Confidence floor: below this, the engine stays silent rather than guess. */
export const SUGGESTION_MIN_SCORE = 0.5

/**
 * Score one catalogue candidate against one analysed document topic.
 * Deterministic and symmetric in tie-breaking by construction — ordering
 * guarantees live in the service (stable sort by score desc, then label asc).
 */
export function scoreCandidate(docTopic: SuggestionSourceTopic, catalogueLabel: string): { score: number; matchedOn: string } {
  const docTokens = new Set<string>([
    ...tokenizeLabel(docTopic.name),
    ...(docTopic.subtopics ?? []).flatMap(s => tokenizeLabel(s)),
    ...(docTopic.aliases ?? []).flatMap(a => tokenizeLabel(a)),
  ])
  const catTokens = new Set<string>(tokenizeLabel(catalogueLabel))
  const direct = jaccard(docTokens, catTokens)
  // Subtopic containment: an analysed subtopic matching the catalogue label
  // exactly is a strong signal even when the section title is broader.
  let contained = 0
  for (const s of docTopic.subtopics ?? []) {
    const sTokens = new Set<string>(tokenizeLabel(s))
    if (sTokens.size > 0 && [...sTokens].every(t => catTokens.has(t))) contained = Math.max(contained, jaccard(sTokens, catTokens))
  }
  const score = Math.max(direct, contained)
  const matchedOn = contained > direct && contained > 0 ? 'subtopic' : 'topic-label'
  return { score, matchedOn }
}

/**
 * Rank catalogue candidates for one analysed topic. Bounded: at most
 * MAX_CANDIDATES_PER_TOPIC survive, sorted deterministically (score desc,
 * label asc, refId asc).
 */
export function rankCandidates(
  docTopic: SuggestionSourceTopic,
  catalogue: Array<{ refId: string; label: string; nodeId: string }>,
): SuggestionCandidate[] {
  const scored: SuggestionCandidate[] = []
  for (const c of catalogue) {
    const { score, matchedOn } = scoreCandidate(docTopic, c.label)
    if (score >= SUGGESTION_MIN_SCORE) {
      scored.push({ refId: c.refId, label: c.label, nodeId: c.nodeId, score, matchedOn })
    }
  }
  scored.sort(
    (a, b) => b.score - a.score || a.label.localeCompare(b.label) || a.refId.localeCompare(b.refId),
  )
  return scored.slice(0, MAX_CANDIDATES_PER_TOPIC)
}

// ─── Node-id target helpers ───────────────────────────────────────────────────

export interface MappingTargetNode {
  nodeId: string
  scopeKey: string
}

/**
 * Build a topic-depth node id from resolved catalogue parts. Only topic-depth
 * nodes are mapping targets — branch nodes cannot carry document evidence.
 * Returns null for anything malformed (the graph parsers stay the only
 * authority on the grammar).
 */
export function buildExamTopicNodeId(parts: {
  exam: string
  stage: string
  subject: string
  unit: string
  topic: string
}): string | null {
  const nodeId = buildExamNodeId(parts)
  if (!nodeId) return null
  const segments = nodeId.split(':')
  if (segments.length !== 6) return null // must be topic-depth (exam + 5)
  return nodeId
}

export function buildAcademicTopicNodeId(parts: {
  course: string
  semester: string
  paper: string
  unit: string
  topic: string
}): string | null {
  const nodeId = buildAcademicNodeId(parts)
  if (!nodeId) return null
  const segments = nodeId.split(':')
  if (segments.length !== 6) return null
  return nodeId
}

/** Scope key from a topic-depth node id (the first domain segment). */
export function scopeKeyOfNodeId(nodeId: string): string | null {
  const segments = nodeId.split(':')
  if (segments.length !== 6) return null
  return segments[1]
}

// ─── Creation guards ──────────────────────────────────────────────────────────

export interface CreateMappingInput {
  origin: DocumentMappingOrigin
  evidenceKind: DocumentMappingEvidenceKind
  pages: number[] | null
  locator: string | null
}

/**
 * An owner-created mapping is born OWNER_CONFIRMED (the creation IS the
 * assertion). A suggestion-engine mapping is born SUGGESTED, always.
 */
export function initialStatusFor(origin: DocumentMappingOrigin): DocumentMappingStatus {
  return origin === 'OWNER' ? 'OWNER_CONFIRMED' : 'SUGGESTED'
}

/** Evidence pages must be real 1-based page numbers, bounded and deduped. */
export const MAX_EVIDENCE_PAGES = 40

export function normalizeEvidencePages(pages: unknown): number[] | null {
  if (!Array.isArray(pages)) return null
  const cleaned = [...new Set(
    pages
      .filter((p): p is number => typeof p === 'number' && Number.isFinite(p) && Number.isInteger(p) && p >= 1 && p <= 10000)
  )].sort((a, b) => a - b)
  if (cleaned.length === 0) return null
  return cleaned.slice(0, MAX_EVIDENCE_PAGES)
}

export const MAX_NOTE_CHARS = 500
export const MAX_LOCATOR_CHARS = 200

export function clampNote(raw: string | null | undefined): string | null {
  if (!raw || raw.trim().length === 0) return null
  return raw.trim().slice(0, MAX_NOTE_CHARS)
}

export function clampLocator(raw: string | null | undefined): string | null {
  if (!raw || raw.trim().length === 0) return null
  return raw.trim().slice(0, MAX_LOCATOR_CHARS)
}
