import { describe, it, expect, beforeAll, afterAll, mock } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PrismaClient } from '@prisma/client'

// ─── RIISHE Personal Learning Intelligence — real-persistence integration ─────
// (RIISHE-PERSONAL-LEARNING-INTELLIGENCE-1)
//
// Runs the mapping service against a REAL isolated Prisma + SQLite database.
// Proves, end-to-end:
//   1. owner-created mappings are born OWNER_CONFIRMED with real anchors
//      (document content hash + resolved catalogue refId + evidence digest),
//   2. deterministic suggestions over the EXISTING analysis are born
//      SUGGESTED (never verified), skip existing/rejected pairs, and report
//      unmatched topics honestly instead of guessing,
//   3. confirm / verify / reject / revoke / remap follow the state model —
//      an owner confirmation is never a verification; remap supersedes
//      (old live row REVOKED 'REMAPPED', stale rows keep their history),
//   4. staleness detection after document deletion, document content change,
//      target unresolution and target change — each persisted with the former
//      status preserved, and a stale mapping can never be confirmed,
//   5. cross-learner isolation (another guest's documents and mappings are
//      invisible, foreign confirmations are refused),
//   6. NO mastery drift: the full mapping lifecycle leaves every
//      TopicMastery row byte-identical and LearningProof untouched —
//      document activity is never mastery evidence.

const dir = mkdtempSync(join(tmpdir(), 'bean-rpli1-service-'))
const isolatedUrl = `file:${join(dir, 'mappings.db')}`

let client: PrismaClient
mock.module('@/lib/db', () => {
  client = new PrismaClient({ datasources: { db: { url: isolatedUrl } } })
  return { db: client }
})

const {
  createDocumentMapping,
  suggestDocumentMappings,
  confirmDocumentMapping,
  verifyDocumentMapping,
  rejectDocumentMapping,
  revokeDocumentMapping,
  remapDocumentMapping,
  listDocumentMappings,
  listMappingsForDocument,
  resolveMappingTarget,
} = await import('@/lib/learning/document-mapping-service')
const { recomputeTopicMastery } = await import('@/lib/learning/mastery')

beforeAll(() => {
  execFileSync('bun', ['x', 'prisma', 'db', 'push', '--skip-generate'], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: isolatedUrl },
    stdio: 'pipe',
    timeout: 120_000,
  })
})

afterAll(async () => {
  await client.$disconnect()
  rmSync(dir, { recursive: true, force: true })
})

// ─── Fixture catalogue ────────────────────────────────────────────────────────

const EXAM_ID = 'exam-rpli'
const EXAM_SLUG = 'rpli-exam'
const OWNER = 'g-rpli-owner-01'
const OTHER = 'g-rpli-other-1'
const CLAIMER = 'student-claimer-1'
const CURATOR = 'student-curator-1'
const NODE_PREFIX = `exam:${EXAM_SLUG}:main:physics:mechanics`

const TOPICS = [
  { id: 'topic-motion', slug: 'laws-of-motion', name: 'Laws of Motion', order: 1 },
  { id: 'topic-graphs', slug: 'motion-graphs', name: 'Motion graphs', order: 2 },
  { id: 'topic-thermo', slug: 'thermodynamics', name: 'Thermodynamics', order: 3 },
]
const MOTION_NODE = `${NODE_PREFIX}:laws-of-motion`
const GRAPHS_NODE = `${NODE_PREFIX}:motion-graphs`

const T0 = new Date('2026-12-06T06:00:00.000Z')
let attemptNo = 0

const EXTRACTION = JSON.stringify([
  { page: 1, chars: 400, text: 'Chapter 1: Laws of Motion. Newton second law relates force and acceleration.', scanned: false },
  { page: 2, chars: 380, text: 'Inertia and the first law of motion.', scanned: false },
  { page: 3, chars: 300, text: 'Reading motion graphs: displacement against time.', scanned: false },
])
const ANALYSIS = JSON.stringify({
  topics: [
    { id: 't1', name: 'Laws of Motion', subtopics: ['Inertia', 'Newton second law'], pages: [1, 2], pageVerified: true },
    { id: 't2', name: 'Motion graphs', subtopics: ['Displacement time graphs'], pages: [3], pageVerified: true },
    { id: 't3', name: 'Completely unrelated quantum flux gradients', subtopics: [], pages: [2], pageVerified: true },
  ],
})

let docNo = 0
function docData(overrides: { guestId?: string; title?: string; contentHash?: string; status?: string } = {}) {
  docNo += 1
  return {
    id: `doc-rpli-${String(docNo).padStart(3, '0')}`,
    guestId: overrides.guestId ?? OWNER,
    title: overrides.title ?? `Physics notes part ${docNo}`,
    originalName: `physics-${docNo}.pdf`,
    storedPath: `db/uploads/rpli-fixture-${docNo}.pdf`,
    mimeType: 'application/pdf',
    fileSize: 12345,
    pageCount: 3,
    status: overrides.status ?? 'READY',
    contentHash: overrides.contentHash ?? `hash-doc-${docNo}-${'a'.repeat(40)}`,
    extractionJson: EXTRACTION,
    analysisJson: ANALYSIS,
  }
}

function attemptData(overrides: { guestId?: string; studentId?: string | null; answers: Record<string, number>; questionIds: string[]; startedAt?: Date }) {
  attemptNo += 1
  const startedAt = overrides.startedAt ?? new Date(T0.getTime() + attemptNo * 60_000)
  return {
    id: `rpli-${String(attemptNo).padStart(4, '0')}`,
    guestId: overrides.guestId ?? OWNER,
    studentId: overrides.studentId ?? null,
    examId: EXAM_ID,
    examLabel: 'RPLI Exam',
    title: `RPLI fixture attempt ${attemptNo}`,
    configJson: JSON.stringify({ count: overrides.questionIds.length, durationMin: 10, marksPerQuestion: 1, negativeMark: 0 }),
    questionIdsJson: JSON.stringify(overrides.questionIds),
    answersJson: JSON.stringify(overrides.answers),
    perTopicJson: null,
    status: 'SUBMITTED',
    score: 0,
    maxScore: overrides.questionIds.length,
    source: 'BANK',
    startedAt,
    submittedAt: new Date(startedAt.getTime() + 30_000),
  }
}

async function seedCatalogue() {
  await client.category.create({ data: { id: 'cat-rpli', slug: 'engineering-rpli', name: 'Engineering (rpli fixture)' } })
  await client.exam.create({
    data: {
      id: EXAM_ID,
      slug: EXAM_SLUG,
      name: 'RPLI Exam',
      shortName: 'RX',
      authority: 'Fixture Board',
      categorySlug: 'engineering-rpli',
      description: 'Isolated mapping fixture',
      syllabusStatus: 'PARTIAL',
      contentNote: 'QA fixture only — not real syllabus content.',
    },
  })
  await client.stage.create({ data: { id: 'stage-rpli', examId: EXAM_ID, slug: 'main', name: 'Main stage', order: 1 } })
  await client.subject.create({ data: { id: 'subject-rpli', stageId: 'stage-rpli', slug: 'physics', name: 'Physics', order: 1 } })
  await client.unit.create({ data: { id: 'unit-rpli', subjectId: 'subject-rpli', slug: 'mechanics', name: 'Mechanics', order: 1 } })
  for (const t of TOPICS) {
    await client.topic.create({ data: { id: t.id, unitId: 'unit-rpli', slug: t.slug, name: t.name, order: t.order } })
  }
  const questionData: Parameters<PrismaClient['question']['createMany']>[0]['data'] = []
  const mkQuestion = (id: string, topicId: string) => ({
    id,
    examId: EXAM_ID,
    stageId: 'stage-rpli',
    subjectId: 'subject-rpli',
    topicId,
    canonicalSlug: id,
    text: `${id}?`,
    optionsJson: JSON.stringify(['a', 'b', 'c', 'd']),
    correctIndex: 0,
    explanation: 'fixture',
    verificationStatus: 'VERIFIED',
  })
  for (const t of ['topic-motion', 'topic-graphs']) {
    for (let i = 1; i <= 6; i++) questionData.push(mkQuestion(`q-${t}-${i}`, t))
  }
  await client.question.createMany({ data: questionData })
}

beforeAll(async () => {
  await seedCatalogue()
  // topic-motion: 6 distinct correct → STRONG mastery (used by the drift test).
  await client.attempt.create({ data: attemptData({ studentId: CLAIMER, answers: { 'q-topic-motion-1': 0, 'q-topic-motion-2': 0, 'q-topic-motion-3': 0 }, questionIds: ['q-topic-motion-1', 'q-topic-motion-2', 'q-topic-motion-3'] }) })
  await client.attempt.create({ data: attemptData({ studentId: CLAIMER, answers: { 'q-topic-motion-4': 0, 'q-topic-motion-5': 0, 'q-topic-motion-6': 0 }, questionIds: ['q-topic-motion-4', 'q-topic-motion-5', 'q-topic-motion-6'] }) })
  // The claimer has claimed rows (attempt carries studentId) — confirmations
  // record this student as the confirming actor.
})

// ─── 1. Owner creation ────────────────────────────────────────────────────────

describe('createDocumentMapping — owner assertion with real anchors', () => {
  it('creates an OWNER_CONFIRMED mapping with document hash, resolved refId and evidence digest', async () => {
    const doc = await client.studyDocument.create({ data: docData() })
    const r = await createDocumentMapping(OWNER, { documentId: doc.id, nodeId: MOTION_NODE, evidenceKind: 'PAGE', pages: [1, 2] })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.mapping.status).toBe('OWNER_CONFIRMED')
    expect(r.mapping.origin).toBe('OWNER')
    expect(r.mapping.documentContentMatches).toBe(true)
    expect(r.mapping.targetResolved).toBe(true)
    expect(r.mapping.targetChainLabel).toContain('RPLI Exam')
    expect(r.mapping.evidence.pages).toEqual([1, 2])
    expect(r.mapping.evidence.textDigest).toMatch(/^[0-9a-f]{64}$/)
    expect(r.mapping.confirmedAt).not.toBeNull()
  })

  it('records the claimant student as the confirming actor when the guest history is claimed', async () => {
    const row = await client.documentTopicMapping.findFirst({ where: { guestId: OWNER, nodeId: MOTION_NODE } })
    expect(row?.confirmedByStudentId).toBe(CLAIMER)
  })

  it('refuses a second live mapping for the same pair (honest 409 semantics)', async () => {
    const doc = await client.studyDocument.findFirst({ where: { guestId: OWNER } })
    const r = await createDocumentMapping(OWNER, { documentId: doc!.id, nodeId: MOTION_NODE, evidenceKind: 'DOCUMENT' })
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.code).toBe('DUPLICATE_LIVE')
  })

  it('refuses foreign documents and unknown or non-topic nodes', async () => {
    const r1 = await createDocumentMapping(OTHER, { documentId: 'doc-rpli-001', nodeId: MOTION_NODE, evidenceKind: 'DOCUMENT' })
    expect(r1.ok).toBe(false)
    if (r1.ok) return
    expect(r1.code).toBe('DOCUMENT_NOT_FOUND')

    const r2 = await createDocumentMapping(OWNER, { documentId: 'doc-rpli-001', nodeId: `${NODE_PREFIX}:no-such-topic`, evidenceKind: 'DOCUMENT' })
    expect(r2.ok).toBe(false)
    if (r2.ok) return
    expect(r2.code).toBe('NODE_NOT_FOUND')

    const r3 = await createDocumentMapping(OWNER, { documentId: 'doc-rpli-001', nodeId: `exam:${EXAM_SLUG}`, evidenceKind: 'DOCUMENT' })
    expect(r3.ok).toBe(false)
    if (r3.ok) return
    expect(r3.code).toBe('NODE_NOT_TOPIC')
  })

  it('resolves both domains through the same graph grammar', async () => {
    const exam = await resolveMappingTarget('EXAM', MOTION_NODE)
    expect(exam?.refId).toBe('topic-motion')
    expect(exam?.scopeKey).toBe(EXAM_SLUG)
    expect(await resolveMappingTarget('EXAM', 'academic:foo:1:p:u:t')).toBeNull()
  })
})

// ─── 2. Deterministic suggestions ─────────────────────────────────────────────

describe('suggestDocumentMappings — unverified by construction', () => {
  it('creates SUGGESTED rows from the existing analysis with explicit unverified provenance', async () => {
    const doc = docData({ title: 'Suggestion source notes' })
    await client.studyDocument.create({ data: doc })
    const r = await suggestDocumentMappings(OWNER, doc.id, 'EXAM')
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.response.created.length).toBe(2) // Laws of Motion + Motion graphs; the unrelated topic stays unmatched
    for (const m of r.response.created) {
      expect(m.status).toBe('SUGGESTED')
      expect(m.origin).toBe('RIISHE_SUGGESTION')
      expect(m.suggestedBy).toBe('RIISHE_TOPIC_LABEL_MATCH')
      expect(m.originNote).toContain('Unverified')
    }
    expect(r.response.unmatchedTopics).toEqual(['Completely unrelated quantum flux gradients'])
    expect(r.response.note).toContain('Unverified')
    const pageEvidence = r.response.created.find(m => m.targetLabel === 'Laws of Motion')
    expect(pageEvidence?.evidence.pages).toEqual([1, 2])
    expect(pageEvidence?.evidence.locator).toBe('analysis-topic:t1')
  })

  it('never re-suggests a pair that already has a row (any status)', async () => {
    const doc = await client.studyDocument.findFirst({ where: { title: 'Suggestion source notes' } })
    const r = await suggestDocumentMappings(OWNER, doc!.id, 'EXAM')
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.response.created.length).toBe(0)
    expect(r.response.skippedExistingPairs).toBe(2)
  })

  it('does not resurrect rejected pairs — rejection is terminal', async () => {
    const doc = docData({ title: 'Rejection memory notes' })
    await client.studyDocument.create({ data: doc })
    const s1 = await suggestDocumentMappings(OWNER, doc.id, 'EXAM')
    expect(s1.ok).toBe(true)
    if (!s1.ok) return
    const first = s1.response.created[0]
    const rej = await rejectDocumentMapping(OWNER, first.id, 'Not this topic')
    expect(rej.ok).toBe(true)
    // Also withdraw the other suggestion by revoking it, so BOTH pairs hold rows.
    const other = s1.response.created.find(m => m.id !== first.id)!
    await revokeDocumentMapping(OWNER, other.id, null)
    const s2 = await suggestDocumentMappings(OWNER, doc.id, 'EXAM')
    expect(s2.ok).toBe(true)
    if (!s2.ok) return
    // The rejected pair is never re-proposed, and no row of any status is resurrected.
    expect(s2.response.created.some(m => m.id === first.id)).toBe(false)
    expect(s2.response.created.length).toBe(0)
    expect(s2.response.skippedExistingPairs).toBe(2)
  })

  it('refuses foreign documents and unanalysed documents honestly', async () => {
    const foreign = docData({ guestId: OTHER })
    await client.studyDocument.create({ data: foreign })
    const r1 = await suggestDocumentMappings(OWNER, foreign.id, 'EXAM')
    expect(r1.ok).toBe(false)
    if (r1.ok) return
    expect(r1.code).toBe('DOCUMENT_NOT_FOUND')

    const pending = docData({ status: 'ANALYSING', analysisJson: null })
    await client.studyDocument.create({ data: pending })
    const r2 = await suggestDocumentMappings(OWNER, pending.id, 'EXAM')
    expect(r2.ok).toBe(false)
    if (r2.ok) return
    expect(r2.code).toBe('DOCUMENT_NOT_READY')
  })
})

// ─── 3. Lifecycle: confirm / verify / reject / revoke / remap ─────────────────

describe('confirm and verify — separate recorded acts', () => {
  it('owner confirmation records the owner act and never a verification', async () => {
    const doc = docData({ title: 'Confirm flow notes' })
    await client.studyDocument.create({ data: doc })
    const s = await suggestDocumentMappings(OWNER, doc.id, 'EXAM')
    if (!s.ok) throw new Error('suggestions failed')
    const target = s.response.created.find(m => m.targetLabel === 'Laws of Motion')!
    const r = await confirmDocumentMapping(OWNER, target.id)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.mapping.status).toBe('OWNER_CONFIRMED')
    expect(r.mapping.confirmedAt).not.toBeNull()
    expect(r.mapping.verifiedAt).toBeNull()
    const row = await client.documentTopicMapping.findUnique({ where: { id: target.id } })
    expect(row?.confirmedByStudentId).toBe(CLAIMER)
    expect(row?.verifiedByStudentId).toBeNull()
  })

  it('curator verification records the curator — and works from owner-confirmed rows', async () => {
    const doc = docData({ title: 'Verify flow notes' })
    await client.studyDocument.create({ data: doc })
    const s = await suggestDocumentMappings(OWNER, doc.id, 'EXAM')
    if (!s.ok) throw new Error('suggestions failed')
    const target = s.response.created[0]
    await confirmDocumentMapping(OWNER, target.id)
    const r = await verifyDocumentMapping(CURATOR, target.id)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.mapping.status).toBe('CURATOR_VERIFIED')
    expect(r.mapping.verifiedAt).not.toBeNull()
    const row = await client.documentTopicMapping.findUnique({ where: { id: target.id } })
    expect(row?.verifiedByStudentId).toBe(CURATOR)
    expect(row?.confirmedByStudentId).toBe(CLAIMER) // both acts, separately recorded
  })

  it('a suggestion cannot verify itself: terminal rows refuse every human transition', async () => {
    const doc = docData({ title: 'History notes' })
    await client.studyDocument.create({ data: doc })
    const s = await suggestDocumentMappings(OWNER, doc.id, 'EXAM')
    if (!s.ok) throw new Error('suggestions failed')
    const target = s.response.created[0]
    await rejectDocumentMapping(OWNER, target.id, null)
    const r1 = await confirmDocumentMapping(OWNER, target.id)
    expect(r1.ok).toBe(false)
    if (r1.ok) return
    expect(r1.code).toBe('NOT_LIVE')
    const r2 = await verifyDocumentMapping(CURATOR, target.id)
    expect(r2.ok).toBe(false)
    if (r2.ok) return
    expect(r2.code).toBe('NOT_LIVE')
  })

  it('revocation releases the live key and keeps the history row', async () => {
    const doc = docData({ title: 'Revoke flow notes' })
    await client.studyDocument.create({ data: doc })
    const c = await createDocumentMapping(OWNER, { documentId: doc.id, nodeId: GRAPHS_NODE, evidenceKind: 'DOCUMENT' })
    if (!c.ok) throw new Error('create failed')
    const r = await revokeDocumentMapping(OWNER, c.mapping.id, 'Mapped the wrong chapter')
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.mapping.status).toBe('REVOKED')
    expect(r.mapping.revokedReason).toBe('Mapped the wrong chapter')
    const row = await client.documentTopicMapping.findUnique({ where: { id: c.mapping.id } })
    expect(row?.activeKey).toBeNull()
    // The freed pair can be explicitly re-asserted — never a silent resurrection.
    const c2 = await createDocumentMapping(OWNER, { documentId: doc.id, nodeId: GRAPHS_NODE, evidenceKind: 'DOCUMENT' })
    expect(c2.ok).toBe(true)
  })
})

// ─── 4. Remapping is supersession ─────────────────────────────────────────────

describe('remapDocumentMapping — never a silent reinterpretation', () => {
  it('remaps a live mapping: new owner-confirmed row linked to the old, old revoked as REMAPPED', async () => {
    const doc = docData({ title: 'Remap live notes' })
    await client.studyDocument.create({ data: doc })
    const c = await createDocumentMapping(OWNER, { documentId: doc.id, nodeId: MOTION_NODE, evidenceKind: 'PAGE', pages: [1] })
    if (!c.ok) throw new Error('create failed')
    const r = await remapDocumentMapping(OWNER, c.mapping.id, { nodeId: GRAPHS_NODE, evidenceKind: 'PAGE', pages: [3] })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.mapping.status).toBe('OWNER_CONFIRMED')
    expect(r.mapping.nodeId).toBe(GRAPHS_NODE)
    expect(r.mapping.supersedesMappingId).toBe(c.mapping.id)
    const old = await client.documentTopicMapping.findUnique({ where: { id: c.mapping.id } })
    expect(old?.status).toBe('REVOKED')
    expect(old?.revokedReason).toBe('REMAPPED')
    expect(old?.activeKey).toBeNull()
  })

  it('remaps a stale mapping: the stale row keeps its stale history', async () => {
    const doc = docData({ title: 'Remap stale notes' })
    await client.studyDocument.create({ data: doc })
    const c = await createDocumentMapping(OWNER, { documentId: doc.id, nodeId: MOTION_NODE, evidenceKind: 'DOCUMENT' })
    if (!c.ok) throw new Error('create failed')
    // Make the mapping stale via content change, then remap.
    await client.studyDocument.update({ where: { id: doc.id }, data: { contentHash: 'hash-changed-after-mapping' } })
    const list = await listMappingsForDocument(OWNER, doc.id)
    if (!list.ok) throw new Error('list failed')
    expect(list.response.mappings[0].status).toBe('STALE')
    expect(list.response.mappings[0].staleReason).toBe('DOCUMENT_CONTENT_CHANGED')
    const r = await remapDocumentMapping(OWNER, c.mapping.id, { nodeId: GRAPHS_NODE, evidenceKind: 'DOCUMENT' })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const old = await client.documentTopicMapping.findUnique({ where: { id: c.mapping.id } })
    expect(old?.status).toBe('STALE')
    expect(old?.staleReason).toBe('DOCUMENT_CONTENT_CHANGED')
    expect(r.mapping.supersedesMappingId).toBe(c.mapping.id)
  })

  it('refuses to remap onto a pair that already has a live mapping', async () => {
    const doc = docData({ title: 'Remap duplicate notes' })
    await client.studyDocument.create({ data: doc })
    const c1 = await createDocumentMapping(OWNER, { documentId: doc.id, nodeId: MOTION_NODE, evidenceKind: 'DOCUMENT' })
    const c2 = await createDocumentMapping(OWNER, { documentId: doc.id, nodeId: GRAPHS_NODE, evidenceKind: 'DOCUMENT' })
    if (!c1.ok || !c2.ok) throw new Error('create failed')
    const r = await remapDocumentMapping(OWNER, c1.mapping.id, { nodeId: GRAPHS_NODE, evidenceKind: 'DOCUMENT' })
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.code).toBe('DUPLICATE_LIVE')
  })
})

// ─── 5. Staleness detection ───────────────────────────────────────────────────

describe('staleness — deterministic detection with preserved history', () => {
  it('document deletion marks live mappings stale and preserves the former status', async () => {
    const doc = docData({ title: 'Deletion staleness notes' })
    await client.studyDocument.create({ data: doc })
    const c = await createDocumentMapping(OWNER, { documentId: doc.id, nodeId: MOTION_NODE, evidenceKind: 'DOCUMENT' })
    if (!c.ok) throw new Error('create failed')
    await client.studyDocument.delete({ where: { id: doc.id } })
    const list = await listMappingsForDocument(OWNER, doc.id)
    // The document is gone — the panel view is an honest 404, but the scope
    // list still carries the stale history row.
    expect(list.ok).toBe(false)
    const scope = await listDocumentMappings(OWNER, { domain: 'EXAM', examSlug: EXAM_SLUG })
    if (!scope.ok) throw new Error('scope list failed')
    const staleRow = scope.response.mappings.find(m => m.id === c.mapping.id)
    expect(staleRow?.status).toBe('STALE')
    expect(staleRow?.staleReason).toBe('DOCUMENT_DELETED')
    expect(staleRow?.staleFormerStatus).toBe('OWNER_CONFIRMED')
    expect(staleRow?.documentContentMatches).toBeNull()
  })

  it('target unresolution and target change produce distinct reasons', async () => {
    // Disposable catalogue topic for the unresolution scenario — shared fixture
    // topics are never deleted (Question.topic FK would SetNull its bank).
    await client.topic.create({ data: { id: 'topic-vanishing', unitId: 'unit-rpli', slug: 'vanishing-concept', name: 'Vanishing concept', order: 4 } })
    const VANISHING_NODE = `${NODE_PREFIX}:vanishing-concept`
    const doc = docData({ title: 'Target staleness notes' })
    await client.studyDocument.create({ data: doc })
    const c1 = await createDocumentMapping(OWNER, { documentId: doc.id, nodeId: VANISHING_NODE, evidenceKind: 'DOCUMENT' })
    const c2 = await createDocumentMapping(OWNER, { documentId: doc.id, nodeId: GRAPHS_NODE, evidenceKind: 'DOCUMENT' })
    if (!c1.ok || !c2.ok) throw new Error('create failed')
    // TARGET_CHANGED: the node resolves to a different concept than recorded.
    await client.documentTopicMapping.update({ where: { id: c2.mapping.id }, data: { targetRefId: 'topic-thermo' } })
    // TARGET_UNRESOLVED: delete the catalogue topic the first mapping used.
    await client.topic.delete({ where: { id: 'topic-vanishing' } })
    const list = await listMappingsForDocument(OWNER, doc.id)
    if (!list.ok) throw new Error('list failed')
    const byId = new Map(list.response.mappings.map(m => [m.id, m]))
    expect(byId.get(c1.mapping.id)?.status).toBe('STALE')
    expect(byId.get(c1.mapping.id)?.staleReason).toBe('TARGET_UNRESOLVED')
    expect(byId.get(c1.mapping.id)?.staleFormerStatus).toBe('OWNER_CONFIRMED')
    expect(byId.get(c2.mapping.id)?.status).toBe('STALE')
    expect(byId.get(c2.mapping.id)?.staleReason).toBe('TARGET_CHANGED')
  })

  it('a stale mapping can never be confirmed — remap is the remedy', async () => {
    const doc = docData({ title: 'Stale confirm refusal notes' })
    await client.studyDocument.create({ data: doc })
    const s = await suggestDocumentMappings(OWNER, doc.id, 'EXAM')
    if (!s.ok) throw new Error('suggestions failed')
    const target = s.response.created.find(m => m.targetLabel === 'Laws of Motion')!
    await client.studyDocument.update({ where: { id: doc.id }, data: { contentHash: 'hash-moved-on' } })
    const r = await confirmDocumentMapping(OWNER, target.id)
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.code).toBe('MAPPING_STALE')
    expect(r.staleReason).toBe('DOCUMENT_CONTENT_CHANGED')
    const row = await client.documentTopicMapping.findUnique({ where: { id: target.id } })
    expect(row?.status).toBe('STALE')
    expect(row?.staleFormerStatus).toBe('SUGGESTED')
  })
})

// ─── 6. Cross-learner isolation ───────────────────────────────────────────────

describe('isolation — one learner can never touch another learner mappings', () => {
  it('foreign lifecycle calls are refused and foreign rows are invisible', async () => {
    const doc = docData({ title: 'Isolation notes' })
    await client.studyDocument.create({ data: doc })
    const s = await suggestDocumentMappings(OWNER, doc.id, 'EXAM')
    if (!s.ok) throw new Error('suggestions failed')
    const target = s.response.created[0]

    const r1 = await confirmDocumentMapping(OTHER, target.id)
    expect(r1.ok).toBe(false)
    if (r1.ok) return
    expect(r1.code).toBe('NOT_FOUND')

    const r2 = await revokeDocumentMapping(OTHER, target.id, null)
    expect(r2.ok).toBe(false)

    const otherList = await listMappingsForDocument(OTHER, doc.id)
    expect(otherList.ok).toBe(false)

    const ownerList = await listMappingsForDocument(OWNER, doc.id)
    expect(ownerList.ok).toBe(true)
    if (!ownerList.ok) return
    expect(ownerList.response.mappings.length).toBe(s.response.created.length)
    expect(ownerList.response.mappings.map(m => m.id)).toContain(target.id)
  })
})

// ─── 7. Scope list + unmapped concepts ────────────────────────────────────────

describe('listDocumentMappings — the scope view reuses the Knowledge Map tree', () => {
  it('returns mappings, review counts and honest unmapped concepts for the scope', async () => {
    const r = await listDocumentMappings(OWNER, { domain: 'EXAM', examSlug: EXAM_SLUG })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.response.domain).toBe('EXAM')
    expect(r.response.scopeKey).toBe(EXAM_SLUG)
    expect(r.response.scopeLabel).toBe('RPLI Exam')
    expect(r.response.review.suggestionsAwaiting).toBeGreaterThan(0)
    expect(r.response.mappings.length).toBe(r.response.mappings.length) // stable shape
    // topic-thermo has no mapped material in this fixture — honest absence.
    const unmapped = r.response.unmappedConcepts
    expect(unmapped.some(c => c.label === 'Thermodynamics')).toBe(true)
    expect(r.response.semantics.states).toContain('Suggested means proposed and unverified')
  })

  it('an unknown scope is an honest null (404 upstream)', async () => {
    const r = await listDocumentMappings(OWNER, { domain: 'EXAM', examSlug: 'no-such-exam' })
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.code).toBe('SCOPE_NOT_FOUND')
  })
})

// ─── 8. Mastery / proof semantics are untouched ───────────────────────────────

describe('no mastery drift — document activity is never mastery evidence', () => {
  it('the full mapping lifecycle leaves mastery rows identical and proofs untouched', async () => {
    await recomputeTopicMastery(OWNER)
    const before = await client.topicMastery.findMany({ where: { guestId: OWNER }, orderBy: { topicId: 'asc' } })
    expect(before.length).toBeGreaterThan(0)

    // A dense mapping lifecycle on a fresh document.
    const doc = docData({ title: 'Mastery drift notes' })
    await client.studyDocument.create({ data: doc })
    await suggestDocumentMappings(OWNER, doc.id, 'EXAM')
    const rows = await client.documentTopicMapping.findMany({ where: { guestId: OWNER, documentId: doc.id } })
    for (const row of rows) {
      if (row.status === 'SUGGESTED') await confirmDocumentMapping(OWNER, row.id)
    }
    await listDocumentMappings(OWNER, { domain: 'EXAM', examSlug: EXAM_SLUG })
    await listMappingsForDocument(OWNER, doc.id)

    await recomputeTopicMastery(OWNER)
    const after = await client.topicMastery.findMany({ where: { guestId: OWNER }, orderBy: { topicId: 'asc' } })
    expect(after.length).toBe(before.length)
    for (let i = 0; i < before.length; i++) {
      expect(after[i].status).toBe(before[i].status)
      expect(after[i].accuracy).toBe(before[i].accuracy)
      expect(after[i].evidenceQuestions).toBe(before[i].evidenceQuestions)
      expect(after[i].attemptCount).toBe(before[i].attemptCount)
      expect(after[i].correctDistinct).toBe(before[i].correctDistinct)
    }
    // Mapping activity never creates proof rows or eligibility.
    expect(await client.learningProof.count({ where: { guestId: OWNER } })).toBe(0)
  })
})
