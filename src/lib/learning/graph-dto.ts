// ─── Learning Intelligence Graph DTOs (LEARNING-INTELLIGENCE-FOUNDATION-1) ────
// The graph connects the real curriculum catalogue to the learner's real,
// already-persisted evidence (TopicMastery, RevisionScheduleItem, MistakeRecord,
// StudyPlanTask). Every value originates from database records — the graph never
// invents numbers, never averages topic percentages into a parent band, and never
// generates an edge the curriculum does not actually contain.
//
// Domain separation is structural: the government-examination catalogue and the
// academic catalogue have different models, ownership rules, permissions and user
// journeys. Node identity is domain-qualified so identical ids in separate
// catalogues can never collide. The academic domain currently has no catalogue in
// this repository (see docs/LEARNING-INTELLIGENCE-FOUNDATION-1-AUDIT.md §3.2) —
// its adapter is reserved and reports that honestly instead of fabricating nodes.

import type { MasteryStatus } from './dto'

export type GraphDomain = 'EXAM' | 'ACADEMIC'

/** Structural edge kind — the only edge the graph generates today. */
export type GraphEdgeKind = 'CONTAINS'

/** Node kinds of the exam domain (the only catalogue that exists today). */
export type ExamGraphNodeKind = 'EXAM' | 'STAGE' | 'SUBJECT' | 'UNIT' | 'TOPIC'

/**
 * Node kinds reserved for the academic domain. The adapter contract is defined
 * now so future models can adopt it without identifier collisions, but no
 * academic node is ever generated while no academic catalogue exists.
 */
export type AcademicGraphNodeKind =
  | 'ACADEMIC_COURSE'
  | 'SEMESTER'
  | 'PAPER'
  | 'ACADEMIC_UNIT'
  | 'ACADEMIC_TOPIC'

export type GraphNodeKind = ExamGraphNodeKind | AcademicGraphNodeKind

export interface GraphNodeAvailabilityDTO {
  domain: GraphDomain
  available: boolean
  /** Honest reason when unavailable — shown verbatim in the UI. */
  reason: string | null
}

export interface GraphExamSummaryDTO {
  slug: string
  name: string
  shortName: string | null
  categoryName: string
  syllabusStatus: 'VERIFIED' | 'PARTIAL' | 'UNVERIFIED'
}

export interface GraphEdgeDTO {
  fromNodeId: string
  toNodeId: string
  kind: GraphEdgeKind
}

export interface GraphSemanticsDTO {
  /** What the edges mean — always a structural fact, never a pedagogical claim. */
  edges: string
  /** Where mastery truth comes from. */
  masterySource: string
  /** How parent numbers are computed (the weighted rule). */
  parentAggregation: string
  /** How document-derived labels are treated. */
  documentLabels: string
}

/** Coverage summary for a parent node (or the whole exam). */
export interface GraphCoverageDTO {
  totalTopics: number
  topicsWithEvidence: number
  topicsWithoutEvidence: number
  topicsWithInsufficientEvidence: number
  topicsLearning: number
  topicsDeveloping: number
  topicsStrong: number
  topicsNeedsRevision: number
  /** Σ distinct answered questions across the covered topics. */
  totalDistinctEvidence: number
  /**
   * Evidence-weighted accuracy = Σ correctDistinct / Σ evidenceQuestions.
   * Null when the covered topics hold no evidence at all. Never the average of
   * topic percentages — a topic with 40 questions outweighs one with 2.
   */
  weightedAccuracyPct: number | null
  /** True when coverage was capped (defensive bound, never hit by seeded exams). */
  truncated: boolean
}

/** Evidence-backed learner state for ONE catalogue topic (reused, not recomputed). */
export interface GraphTopicStateDTO {
  nodeId: string
  refId: string
  label: string
  /** Existing Phase 3B band — no row means NOT_ASSESSED. */
  masteryStatus: MasteryStatus
  accuracyPct: number | null
  distinctEvidence: number
  attemptCount: number
  correctDistinct: number
  statusReason: string | null
  lastActivityAt: string | null
  /** Spaced-revision state for this topic (existing ladder), when present. */
  revision: {
    dueState: 'OVERDUE' | 'DUE_TODAY' | 'UPCOMING'
    nextDueAt: string | null
    intervalDays: number | null
    repetitions: number
    lapses: number
    lastOutcome: string | null
    misconceptionFlag: boolean
  } | null
  /** Evidence-backed mistake records for this topic (existing mistake ledger). */
  openMistakes: number
  repeatGapMistakes: number
  /** VERIFIED catalogue questions available for this topic (honest next-step input). */
  verifiedBank: number
  evidenceLevel: 'NO_EVIDENCE' | 'BELOW_BAND_THRESHOLD' | 'BANDED'
}

/** A branch node (EXAM/STAGE/SUBJECT/UNIT) with coverage over its descendant topics. */
export interface GraphBranchNodeDTO {
  nodeType: 'BRANCH'
  nodeId: string
  kind: Exclude<GraphNodeKind, 'TOPIC' | 'ACADEMIC_TOPIC'>
  refId: string
  label: string
  curriculumHref: string | null
  coverage: GraphCoverageDTO
  children: GraphTreeNodeDTO[]
}

/** A leaf topic node with the learner's evidence-backed state. */
export interface GraphTopicNodeDTO {
  nodeType: 'TOPIC'
  nodeId: string
  kind: 'TOPIC' | 'ACADEMIC_TOPIC'
  refId: string
  label: string
  state: GraphTopicStateDTO
}

export type GraphTreeNodeDTO = GraphBranchNodeDTO | GraphTopicNodeDTO

/**
 * Unmapped document-learning activity — RIISHE document test results keyed by
 * free-text labels. These are NOT curriculum concepts: they are surfaced for
 * orientation only, with explicit provenance, and never merged into the graph.
 */
export interface GraphUnmappedDocumentActivityDTO {
  label: string
  attemptCount: number
  correctCount: number
  lastActivityAt: string | null
  provenance: string
}

export interface KnowledgeMapDTO {
  domain: 'EXAM'
  domainAvailability: GraphNodeAvailabilityDTO[]
  exams: GraphExamSummaryDTO[]
  selectedExam: {
    slug: string
    name: string
    syllabusStatus: 'VERIFIED' | 'PARTIAL' | 'UNVERIFIED'
    contentNote: string | null
  } | null
  tree: GraphBranchNodeDTO | null
  examCoverage: GraphCoverageDTO | null
  unmappedDocumentActivity: GraphUnmappedDocumentActivityDTO[]
  semantics: GraphSemanticsDTO
  /** Mastery rows referencing topics the current catalogue no longer contains. */
  unresolvedEvidenceCount: number
  generatedAt: string
}

export interface AcademicCourseSummaryDTO {
  slug: string
  title: string
  code: string | null
  programme: string | null
  visibility: 'PRIVATE' | 'ORG' | 'PUBLIC'
  publicationStatus: 'DRAFT' | 'PUBLISHED'
  ownedByViewer: boolean
}

/**
 * The academic domain map — real courses from the ACADEMIC-CATALOG-1 catalogue,
 * filtered by the established visibility rules (PRIVATE owner-only; ORG active
 * members; PUBLIC when PUBLISHED). Learner state comes from the dedicated
 * AcademicTopicMastery rows with the same deterministic semantics as the exam
 * domain. No revision ladder, mistake-ledger or diagnostic claims are made for
 * academic topics — those features are exam-catalogue scoped today and the DTOs
 * report that honestly instead of faking them.
 */
export interface AcademicKnowledgeMapDTO {
  domain: 'ACADEMIC'
  available: true
  courses: AcademicCourseSummaryDTO[]
  selectedCourse: {
    slug: string
    title: string
    code: string | null
    programme: string | null
    description: string | null
    visibility: 'PRIVATE' | 'ORG' | 'PUBLIC'
    publicationStatus: 'DRAFT' | 'PUBLISHED'
    syllabusProvenance: string | null
  } | null
  tree: GraphBranchNodeDTO | null
  courseCoverage: GraphCoverageDTO | null
  semantics: GraphSemanticsDTO
  /** Academic mastery rows referencing topics the catalogue no longer contains. */
  unresolvedEvidenceCount: number
  generatedAt: string
}

export type DomainMapDTO = KnowledgeMapDTO | AcademicKnowledgeMapDTO

export type GraphNextStepKind = 'REVISE' | 'PRACTICE' | 'DIAGNOSTIC' | 'REVIEW_MISTAKES' | 'NONE'

/** Deterministic, explainable next step for one topic. */
export interface GraphNextStepDTO {
  kind: GraphNextStepKind
  label: string
  /** Why this step — always derivable from the shown state. */
  reason: string
  /** Hash route into the existing product experience, when one applies. */
  href: string | null
}

interface TopicDetailBase {
  nodeId: string
  topicId: string
  label: string
  mastery: {
    status: MasteryStatus
    accuracyPct: number | null
    distinctEvidence: number
    attemptCount: number
    correctDistinct: number
    statusReason: string | null
    lastActivityAt: string | null
  }
  revision: TopicDetailRevisionDTO | null
  mistakes: {
    total: number
    repeatGap: number
    /** Most recent evidence-backed mistakes (bounded), for orientation only. */
    recent: {
      id: string
      category: string
      studentTag: string | null
      questionSnippet: string | null
      createdAt: string
    }[]
    /** False for academic topics — the ledger is exam-catalogue scoped today. */
    supported: boolean
    /** Honest note when unsupported, shown verbatim in the UI. */
    note: string | null
  }
  relatedActions: {
    actionKey: string
    type: string
    title: string
    reason: string
    href: string | null
  }[]
  verifiedBank: number
  diagnosticAvailable: boolean
  nextStep: GraphNextStepDTO
  generatedAt: string
}

export interface ExamTopicDetailDTO extends TopicDetailBase {
  domain: 'EXAM'
  description: string | null
  curriculum: {
    exam: { slug: string; name: string }
    stage: { slug: string; name: string }
    subject: { slug: string; name: string }
    unit: { slug: string; name: string }
  }
}

export interface AcademicTopicDetailDTO extends TopicDetailBase {
  domain: 'ACADEMIC'
  curriculum: {
    course: { slug: string; title: string }
    semester: { number: number; label: string | null }
    paper: { id: string; title: string; paperCode: string | null }
    unit: { id: string; title: string }
  }
}

export type TopicDetailDTO = ExamTopicDetailDTO | AcademicTopicDetailDTO

export interface TopicDetailRevisionDTO {
  dueState: 'OVERDUE' | 'DUE_TODAY' | 'UPCOMING'
  nextDueAt: string | null
  intervalDays: number | null
  repetitions: number
  lapses: number
  misconceptionFlag: boolean
  lastOutcome: string | null
}
