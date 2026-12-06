// ─── RIISHE Personal Learning Intelligence — mapping DTO contracts ────────────
// (RIISHE-PERSONAL-LEARNING-INTELLIGENCE-1)
//
// The trustworthy layer connecting an actual learner-owned RIISHE document to
// an actual curriculum concept. Every DTO here is pure data — no DB, no time,
// no LLM. The truth-state model is deliberately small and unambiguous:
//
//   SUGGESTED          — proposed (by the RIISHE suggestion engine or an
//                        explicit owner draft), explicitly UNVERIFIED, waiting
//                        for a human decision.
//   OWNER_CONFIRMED    — the learner asserted the relationship. An assertion,
//                        never a verification.
//   CURATOR_VERIFIED   — an authorized curator (existing permission model:
//                        PYQ_CURATOR/ADMIN) verified the relationship. Stronger
//                        than owner confirmation; never derived from it.
//   REJECTED           — the owner declined a suggestion (terminal).
//   REVOKED            — a live mapping was withdrawn (terminal).
//   STALE              — system-detected invalidity (document deleted/changed,
//                        target unresolved/changed). Never a human verdict.
//
// Honesty rules:
//   • A mapping suggestion is NOT a verified mapping — every suggestion is
//     born SUGGESTED and only an explicit human act (owner confirm / curator
//     verify) moves it forward.
//   • Owner confirmation and curator verification are separate recorded acts
//     with separate actors; no transition path conflates them.
//   • A verified document-to-topic mapping does NOT prove the learner
//     understands the topic. Document activity is learning context, never
//     mastery evidence, and never changes Proof-of-Mastery eligibility.
//   • Stale mappings keep their history (staleFormerStatus) — nothing is
//     silently reinterpreted.

export const DOCUMENT_MAPPING_SCHEMA_VERSION = 1
export const DOCUMENT_MAPPING_ALGORITHM_VERSION = 1

export type DocumentMappingStatus =
  | 'SUGGESTED'
  | 'OWNER_CONFIRMED'
  | 'CURATOR_VERIFIED'
  | 'REJECTED'
  | 'REVOKED'
  | 'STALE'

export type DocumentMappingOrigin = 'RIISHE_SUGGESTION' | 'OWNER'

export type DocumentMappingEvidenceKind = 'PAGE' | 'SECTION' | 'TOPIC_LABEL' | 'DOCUMENT'

export type DocumentMappingStaleReason =
  | 'DOCUMENT_DELETED'
  | 'DOCUMENT_CONTENT_CHANGED'
  | 'TARGET_UNRESOLVED'
  | 'TARGET_CHANGED'

/** The statuses that participate in the single-live-pair uniqueness key. */
export const LIVE_MAPPING_STATUSES: readonly DocumentMappingStatus[] = [
  'SUGGESTED',
  'OWNER_CONFIRMED',
  'CURATOR_VERIFIED',
]

export function isLiveMappingStatus(status: string): status is DocumentMappingStatus {
  return (LIVE_MAPPING_STATUSES as readonly string[]).includes(status)
}

export interface DocumentMappingEvidenceDTO {
  kind: DocumentMappingEvidenceKind
  pages: number[] | null
  locator: string | null
  textDigest: string | null
}

export interface DocumentMappingDTO {
  schemaVersion: number
  id: string
  status: DocumentMappingStatus
  origin: DocumentMappingOrigin
  /** How the suggestion was produced (RIISHE_SUGGESTION rows only). */
  suggestedBy: string | null
  originNote: string | null
  domain: 'EXAM' | 'ACADEMIC'
  scopeKey: string
  scopeLabel: string
  documentId: string
  documentTitle: string
  /** True when the current document hash still matches the mapping-time anchor; null when the document is gone. */
  documentContentMatches: boolean | null
  nodeId: string
  targetLabel: string
  /** Resolved curriculum chain label at mapping time, e.g. "Exam › Stage › Subject › Unit › Topic". */
  targetChainLabel: string | null
  /** True when the target still resolves in the current catalogue to the mapped concept. */
  targetResolved: boolean
  evidence: DocumentMappingEvidenceDTO
  createdAt: string
  updatedAt: string
  confirmedAt: string | null
  verifiedAt: string | null
  rejectedAt: string | null
  rejectReason: string | null
  revokedAt: string | null
  revokedReason: string | null
  staleReason: DocumentMappingStaleReason | null
  staleFormerStatus: DocumentMappingStatus | null
  staleCheckedAt: string | null
  supersedesMappingId: string | null
}

/** A curriculum concept in the current scope with no live mapped study material. */
export interface UnmappedConceptDTO {
  nodeId: string
  refId: string
  label: string
  /** The trimmed catalogue chain, kept honest and short. */
  chainLabel: string
}

export interface DocumentMappingSemanticsDTO {
  source: string
  states: string
  suggestionRule: string
  verificationRule: string
  stalenessRule: string
  masteryRule: string
  privacyRule: string
}

/**
 The disclosure rendered verbatim in both UI surfaces (hub section and the
 document workspace panel). Wording is a contract — the a11y suite pins it.
*/
export const DOCUMENT_MAPPING_SEMANTICS: DocumentMappingSemanticsDTO = {
  source:
    'Mappings connect your own uploaded study material to real curriculum concepts. Everything here starts from documents you uploaded to Riishe — nothing is mapped for anyone else.',
  states:
    'Suggested means proposed and unverified. Owner-confirmed means you asserted the relationship. Curator-verified means an authorized BEAN curator verified it. Rejected and revoked keep their history. Stale means the document or the curriculum changed after the mapping was recorded.',
  suggestionRule:
    'Suggestions are produced deterministically from the analysis Riishe already generated for your document (topic labels matched against the catalogue). A suggestion is never a verified mapping — it waits for an explicit human decision.',
  verificationRule:
    'Confirming is your own assertion. Verification is a separate act by an authorized curator who records their own name and time. Your confirmation never becomes curator verification, and a mapping never verifies itself.',
  stalenessRule:
    'A mapping is detected stale when its document is deleted or its content changed, or when its curriculum target no longer resolves to the same concept. Stale mappings keep their history until you remap or revoke them — nothing is silently reinterpreted.',
  masteryRule:
    'Document reading, uploading, extraction and mapping activity are NOT mastery evidence. A verified mapping does not prove you understand the topic. Only real submitted attempts through the existing assessment engines change mastery.',
  privacyRule:
    'Mappings are private to you. Another learner can never discover your document mappings. Curator verification records the curator for accountability but never exposes your documents, attempts or answers.',
}

export interface DocumentMappingsReviewDTO {
  suggestionsAwaiting: number
  staleNeedingReview: number
  curatorVerified: number
  ownerConfirmed: number
}

export interface DocumentMappingsResponseDTO {
  schemaVersion: number
  domain: 'EXAM' | 'ACADEMIC'
  scopeKey: string
  scopeLabel: string
  mappings: DocumentMappingDTO[]
  mappingsTruncated: boolean
  review: DocumentMappingsReviewDTO
  /** Curriculum concepts in this scope with no live mapped study material (bounded; count is honest). */
  unmappedConcepts: UnmappedConceptDTO[]
  unmappedConceptsTotal: number
  unmappedConceptsTruncated: boolean
  /** Distinct documents with at least one live or stale mapping. */
  mappedDocuments: number
  documentsWithMappingsTruncated: boolean
  semantics: DocumentMappingSemanticsDTO
  exams: Array<{ slug: string; name: string }> | null
  courses: Array<{ slug: string; title: string }> | null
}

export interface SuggestDocumentMappingsResponseDTO {
  schemaVersion: number
  documentId: string
  documentTitle: string
  domain: 'EXAM' | 'ACADEMIC'
  created: DocumentMappingDTO[]
  /** Analysed topics that produced no confident candidate — reported honestly. */
  unmatchedTopics: string[]
  /** (document, target) pairs intentionally skipped because a mapping row already exists for them. */
  skippedExistingPairs: number
  suggestedBy: string
  note: string
}

/** The mappings of ONE document (the RIISHE workspace panel view — both domains). */
export interface DocumentMappingsForDocumentResponseDTO {
  schemaVersion: number
  documentId: string
  documentTitle: string
  documentStatus: string | null
  mappings: DocumentMappingDTO[]
  mappingsTruncated: boolean
  review: DocumentMappingsReviewDTO
  semantics: DocumentMappingSemanticsDTO
}
