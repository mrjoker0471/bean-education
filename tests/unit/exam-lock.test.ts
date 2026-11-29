import { describe, it, expect, mock, beforeEach } from 'bun:test'
import type { NextRequest } from 'next/server'

// ─── EXAM-LOCK-1 — Locked Topic Practice & Intelligent Timer ─────────────────
// Proves, against the real route handlers:
//   1–4.  Topic tests accept exactly the four validated practice durations
//         (30/60/90/120 min) and persist them in the attempt's config snapshot.
//   5.    Arbitrary/missing client durations are rejected server-side; custom
//         timing is refused for official scopes entirely.
//   6.    Resumed attempts retain their ORIGINAL selected duration.
//   7–8.  Official full-exam timing and marking schemes are byte-for-byte
//         unaffected (templates, subject, mixed, revision never carry timingMode).
//   9.    The topic name is hidden from the active runner (masked title +
//         stripped per-question topic labels) while an attempt is IN PROGRESS.
//   10.   Topic context is restored after submission (results/explanations).
//   11.   Attempt ownership is still enforced (404 for wrong guestId).
//   12.   Timeout auto-submission, autosave and idempotent submission are
//         preserved with the server as the only timing authority.

// ─── Pure helper contract ─────────────────────────────────────────────────────
import {
  TOPIC_PRACTICE_DURATIONS_MIN,
  TOPIC_PRACTICE_TIMING_MODE,
  LOCKED_TOPIC_TEST_TITLE,
  isTopicPracticeDuration,
  isLockedTopicPractice,
  runnerTitleFor,
  stripQuestionTopicNames,
} from '@/lib/exam-lock'

// ─── In-memory datastore for the faked Prisma client ─────────────────────────
let attemptSeq = 0

const state = {
  topics: [] as Record<string, unknown>[],
  subjects: [] as Record<string, unknown>[],
  exams: [] as Record<string, unknown>[],
  stages: [] as Record<string, unknown>[],
  templates: [] as Record<string, unknown>[],
  questions: [] as Record<string, unknown>[],
  attempts: [] as Record<string, unknown>[],
  createdAttempts: [] as Record<string, unknown>[],
  attemptUpdates: [] as { id: string; data: Record<string, unknown> }[],
}

const GUEST = 'guest-exam-lock-test'
const OTHER_GUEST = 'guest-not-the-owner-1'

function resetState() {
  attemptSeq = 0
  state.topics = [{
    id: 'topic-1',
    name: 'Kinematics',
    unit: {
      id: 'unit-1',
      subject: {
        id: 'subj-1',
        stage: {
          id: 'stage-1',
          order: 1,
          // CUET UG-style official pattern: 60 min / 50 Q / 250 marks / −1 wrong / +5 correct
          patternJson: JSON.stringify({ durationMin: 60, totalQuestions: 50, totalMarks: 250, negativeMark: 1, marksPerQuestion: 5 }),
          exam: { id: 'exam-1', name: 'CUET Undergraduate', shortName: 'CUET', slug: 'cuet-ug' },
        },
      },
    },
  }]
  state.subjects = [{
    id: 'subj-1',
    stage: {
      id: 'stage-1',
      order: 1,
      patternJson: JSON.stringify({ durationMin: 60, totalQuestions: 50, totalMarks: 250, negativeMark: 1, marksPerQuestion: 5 }),
      exam: { id: 'exam-1', name: 'CUET Undergraduate', shortName: 'CUET', slug: 'cuet-ug' },
    },
  }]
  state.exams = [{ id: 'exam-1', name: 'CUET Undergraduate', shortName: 'CUET', slug: 'cuet-ug' }]
  state.stages = [{ id: 'stage-1', examId: 'exam-1', order: 1, patternJson: JSON.stringify({ durationMin: 60, totalQuestions: 50, totalMarks: 250, negativeMark: 1, marksPerQuestion: 5 }) }]
  state.templates = [{
    id: 'tpl-1',
    examId: 'exam-1',
    title: 'CUET — Full Mock (official pattern)',
    configJson: JSON.stringify({ count: 30, durationMin: 60, marksPerQuestion: 4, negativeMark: 1 }),
    exam: { id: 'exam-1', name: 'CUET Undergraduate', shortName: 'CUET', slug: 'cuet-ug' },
  }]
  state.questions = Array.from({ length: 12 }, (_, i) => ({
    id: `q-${i + 1}`,
    text: `Original practice question ${i + 1} on kinematics`,
    optionsJson: JSON.stringify(['Alpha', 'Beta', 'Gamma', 'Delta']),
    correctIndex: i % 4,
    explanation: `Worked explanation ${i + 1}`,
    topicId: 'topic-1',
    topic: { name: 'Kinematics' },
    examId: 'exam-1',
    subjectId: 'subj-1',
    sourceType: 'ORIGINAL',
    sourcePaper: null,
    year: null,
    verificationStatus: 'VERIFIED',
  }))
  state.attempts = []
  state.createdAttempts = []
  state.attemptUpdates = []
}

function matchesWhere(row: Record<string, unknown>, where: Record<string, unknown>): boolean {
  for (const [key, value] of Object.entries(where)) {
    if (value === undefined || value === null) continue
    if (key === 'id' && typeof value === 'object' && value !== null && 'in' in (value as object)) {
      const list = (value as { in: string[] }).in
      if (!list.includes(row.id as string)) return false
      continue
    }
    if (row[key] !== value) return false
  }
  return true
}

const fakeDb = {
  topic: { findUnique: async ({ where }: { where: { id: string } }) => state.topics.find(t => t.id === where.id) ?? null },
  subject: { findUnique: async ({ where }: { where: { id: string } }) => state.subjects.find(s => s.id === where.id) ?? null },
  exam: { findUnique: async ({ where }: { where: { id: string } }) => state.exams.find(e => e.id === where.id) ?? null },
  stage: { findFirst: async ({ where }: { where: { examId: string } }) => state.stages.find(s => s.examId === where.examId) ?? null },
  testTemplate: { findUnique: async ({ where }: { where: { id: string } }) => state.templates.find(t => t.id === where.id) ?? null },
  question: {
    count: async ({ where }: { where: Record<string, unknown> }) => state.questions.filter(q => matchesWhere(q, where)).length,
    findMany: async ({ where }: { where: Record<string, unknown> }) => state.questions.filter(q => matchesWhere(q, where)),
  },
  attempt: {
    findFirst: async ({ where }: { where: { guestId?: string; status?: string; title?: string } }) => {
      const rows = state.attempts.filter(a =>
        (!where.guestId || a.guestId === where.guestId) &&
        (!where.status || a.status === where.status) &&
        (!where.title || a.title === where.title),
      )
      rows.sort((a, b) => (b.startedAt as Date).getTime() - (a.startedAt as Date).getTime())
      return rows[0] ?? null
    },
    findUnique: async ({ where }: { where: { id: string } }) => {
      const row = state.attempts.find(a => a.id === where.id)
      if (!row) return null
      // The result route uses include: { exam: { select: { slug: true } } }
      return { ...row, exam: state.exams.find(e => e.id === row.examId) ?? null }
    },
    create: async ({ data }: { data: Record<string, unknown> }) => {
      const row = {
        id: `attempt-${++attemptSeq}`,
        startedAt: new Date(),
        submittedAt: null,
        score: null,
        maxScore: null,
        correctCount: null,
        wrongCount: null,
        skippedCount: null,
        timeSpentSec: null,
        perTopicJson: null,
        source: 'BANK',
        documentId: null,
        riisheTestId: null,
        ...data,
      }
      state.attempts.push(row)
      state.createdAttempts.push(row)
      return row
    },
    update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
      const row = state.attempts.find(a => a.id === where.id)!
      Object.assign(row, data)
      state.attemptUpdates.push({ id: where.id, data })
      return { ...row, exam: null }
    },
  },
  riisheQuestion: { findMany: async () => [] },
}

mock.module('@/lib/db', () => ({ db: fakeDb }))
mock.module('@/lib/learning/evidence', () => ({ recordAttemptEvidence: async () => undefined }))

// Import route handlers AFTER the mocks are registered.
const startRoute = await import('@/app/api/tests/start/route')
const attemptRoute = await import('@/app/api/attempts/[id]/route')
const resultRoute = await import('@/app/api/attempts/[id]/result/route')

function req(url: string, method = 'GET', body?: unknown): NextRequest {
  return new Request(url, {
    method,
    headers: { 'content-type': 'application/json', ...(method !== 'GET' ? { origin: 'http://x' } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  }) as unknown as NextRequest
}

const START_URL = 'http://localhost/api/tests/start'

/** Route context for dynamic [id] segments (matches Next.js 16 handler signature). */
function ctx(id: string) {
  return { params: Promise.resolve({ id }) }
}

function startBody(extra: Record<string, unknown>) {
  return { guestId: GUEST, ...extra }
}

function lastCreated() {
  return state.createdAttempts[state.createdAttempts.length - 1]
}

function createdConfig(): { count: number; durationMin: number; marksPerQuestion: number; negativeMark: number; timingMode?: string } {
  return JSON.parse((lastCreated().configJson as string))
}

/** Seed a locked topic-practice attempt directly (as start route would store it). */
function seedTopicAttempt(opts?: { durationMin?: number; startedAgoMin?: number; guestId?: string; answered?: Record<string, number> }) {
  const durationMin = opts?.durationMin ?? 30
  const startedAgoMin = opts?.startedAgoMin ?? 0
  const row = {
    id: `attempt-${++attemptSeq}`,
    guestId: opts?.guestId ?? GUEST,
    templateId: null,
    examId: 'exam-1',
    examLabel: 'CUET',
    title: 'Kinematics — Topic Practice',
    topicId: 'topic-1',
    subjectId: null,
    configJson: JSON.stringify({ count: 10, durationMin, marksPerQuestion: 5, negativeMark: 1, timingMode: TOPIC_PRACTICE_TIMING_MODE }),
    questionIdsJson: JSON.stringify(state.questions.slice(0, 10).map(q => q.id)),
    answersJson: JSON.stringify(opts?.answered ?? {}),
    status: 'IN_PROGRESS',
    score: null,
    maxScore: null,
    correctCount: null,
    wrongCount: null,
    skippedCount: null,
    timeSpentSec: null,
    perTopicJson: null,
    startedAt: new Date(Date.now() - startedAgoMin * 60_000),
    submittedAt: null,
    source: 'BANK',
    documentId: null,
    riisheTestId: null,
  }
  state.attempts.push(row)
  return row
}

beforeEach(resetState)

// ─── 1–4. The four validated durations ────────────────────────────────────────
describe('topic practice duration validation (server-authoritative)', () => {
  for (const minutes of TOPIC_PRACTICE_DURATIONS_MIN) {
    it(`accepts a ${minutes}-minute topic test and persists the custom timing in the config snapshot`, async () => {
      const res = await startRoute.POST(req(START_URL, 'POST', startBody({ topicId: 'topic-1', durationMin: minutes })))
      expect(res.status).toBe(200)
      const body = await res.json()
      expect(body.resumed).toBe(false)
      expect(state.createdAttempts).toHaveLength(1)

      const config = createdConfig()
      expect(config.durationMin).toBe(minutes)
      // The selected duration is explicitly labelled as custom practice timing.
      expect(config.timingMode).toBe(TOPIC_PRACTICE_TIMING_MODE)
      // The exam's own marking scheme is preserved alongside the custom timing.
      expect(config.marksPerQuestion).toBe(5)
      expect(config.negativeMark).toBe(1)
      expect(config.count).toBe(10)

      // Server-generated timing: endsAt derives from startedAt + chosen duration.
      const attempt = lastCreated()
      const expectedEndsAt = (attempt.startedAt as Date).getTime() + minutes * 60_000
      const stateRes = await attemptRoute.GET(req(`http://localhost/api/attempts/${attempt.id}?guestId=${GUEST}`), ctx(attempt.id))
      expect(stateRes.status).toBe(200)
      const st = await stateRes.json()
      expect(st.endsAt).toBe(expectedEndsAt)
      expect(st.config.durationMin).toBe(minutes)
      expect(st.config.timingMode).toBe(TOPIC_PRACTICE_TIMING_MODE)
    })
  }

  it('rejects an arbitrary client duration (45 min is not a preset)', async () => {
    const res = await startRoute.POST(req(START_URL, 'POST', startBody({ topicId: 'topic-1', durationMin: 45 })))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toMatch(/Invalid practice duration/)
    expect(state.createdAttempts).toHaveLength(0)
  })

  it('rejects zero, negative and fractional durations', async () => {
    for (const bad of [0, -30, 30.5]) {
      const res = await startRoute.POST(req(START_URL, 'POST', startBody({ topicId: 'topic-1', durationMin: bad })))
      expect(res.status).toBe(400)
    }
    expect(state.createdAttempts).toHaveLength(0)
  })

  it('rejects a string duration (schema-level rejection)', async () => {
    const res = await startRoute.POST(req(START_URL, 'POST', startBody({ topicId: 'topic-1', durationMin: '60' })))
    expect(res.status).toBe(400)
    expect(state.createdAttempts).toHaveLength(0)
  })

  it('rejects a topic start with NO duration — the choice is mandatory', async () => {
    const res = await startRoute.POST(req(START_URL, 'POST', startBody({ topicId: 'topic-1' })))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toMatch(/Choose a practice duration/)
    expect(state.createdAttempts).toHaveLength(0)
  })
})

// ─── 7. Official exam mode never accepts or needs custom timing ──────────────
describe('official examination mode is preserved (EXAM-LOCK-1 boundary)', () => {
  it('rejects durationMin for a full-exam mixed practice start', async () => {
    const res = await startRoute.POST(req(START_URL, 'POST', startBody({ examId: 'exam-1', durationMin: 120 })))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toMatch(/Custom timing applies only to topic practice/)
    expect(state.createdAttempts).toHaveLength(0)
  })

  it('rejects durationMin for an official template start', async () => {
    const res = await startRoute.POST(req(START_URL, 'POST', startBody({ templateId: 'tpl-1', durationMin: 90 })))
    expect(res.status).toBe(400)
    expect(state.createdAttempts).toHaveLength(0)
  })

  it('full-exam mixed practice keeps the stage pattern\u2019s own timing and marking (no durationMin sent)', async () => {
    const res = await startRoute.POST(req(START_URL, 'POST', startBody({ examId: 'exam-1' })))
    expect(res.status).toBe(200)
    const config = createdConfig()
    // 12 available questions × official pace (60/50 min per question) → 14 min
    expect(config.durationMin).toBe(Math.max(5, Math.round(12 * (60 / 50))))
    expect(config.marksPerQuestion).toBe(5)
    expect(config.negativeMark).toBe(1)
    expect(config.timingMode).toBeUndefined()
  })

  it('official template timing and marking are byte-for-byte preserved', async () => {
    const res = await startRoute.POST(req(START_URL, 'POST', startBody({ templateId: 'tpl-1' })))
    expect(res.status).toBe(200)
    const config = createdConfig()
    expect(config).toEqual({ count: 30, durationMin: 60, marksPerQuestion: 4, negativeMark: 1 })
    expect(config.timingMode).toBeUndefined()
  })

  it('subject practice keeps the official pattern and rejects custom timing', async () => {
    const ok = await startRoute.POST(req(START_URL, 'POST', startBody({ examId: 'exam-1', subjectId: 'subj-1' })))
    expect(ok.status).toBe(200)
    const config = createdConfig()
    expect(config.durationMin).toBe(Math.max(5, Math.round(12 * (60 / 50))))
    expect(config.timingMode).toBeUndefined()
    expect(state.createdAttempts).toHaveLength(1)

    const custom = await startRoute.POST(req(START_URL, 'POST', startBody({ examId: 'exam-1', subjectId: 'subj-1', durationMin: 60 })))
    expect(custom.status).toBe(400)
  })
})

// ─── 6. Resume retains the original selected duration ────────────────────────
describe('attempt resume retains the original duration', () => {
  it('resumes the live attempt unchanged even when a different duration is chosen', async () => {
    const existing = seedTopicAttempt({ durationMin: 30, startedAgoMin: 10 })
    const res = await startRoute.POST(req(START_URL, 'POST', startBody({ topicId: 'topic-1', durationMin: 90 })))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.resumed).toBe(true)
    expect(body.attemptId).toBe(existing.id)
    // No new attempt was created; the original 30-minute config is untouched.
    expect(state.createdAttempts).toHaveLength(0)
    expect(JSON.parse((existing.configJson as string)).durationMin).toBe(30)
  })

  it('creates a fresh attempt with the new duration once the ORIGINAL attempt\u2019s window has expired', async () => {
    // 30-minute attempt started 40 minutes ago: beyond its own 30+5 window.
    const stale = seedTopicAttempt({ durationMin: 30, startedAgoMin: 40 })
    const res = await startRoute.POST(req(START_URL, 'POST', startBody({ topicId: 'topic-1', durationMin: 120 })))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.resumed).toBe(false)
    expect(body.attemptId).not.toBe(stale.id)
    expect(JSON.parse((stale.configJson as string)).durationMin).toBe(30)
    expect(stale.status).toBe('ABANDONED')
    const config = createdConfig()
    expect(config.durationMin).toBe(120)
    expect(config.timingMode).toBe(TOPIC_PRACTICE_TIMING_MODE)
  })
})

// ─── 9. Topic name hidden during an active attempt ────────────────────────────
describe('active-attempt topic masking (lock mode)', () => {
  it('masks the runner title and strips per-question topic labels while IN PROGRESS', async () => {
    await startRoute.POST(req(START_URL, 'POST', startBody({ topicId: 'topic-1', durationMin: 60 })))
    const attempt = lastCreated()
    // The STORED title keeps the topic name (needed for resume matching)…
    expect(attempt.title).toContain('Kinematics')

    const res = await attemptRoute.GET(req(`http://localhost/api/attempts/${attempt.id}?guestId=${GUEST}`), ctx(attempt.id))
    expect(res.status).toBe(200)
    const st = await res.json()
    // …but the ACTIVE RUNNER payload never carries it.
    expect(st.title).toBe(LOCKED_TOPIC_TEST_TITLE)
    expect(st.title).not.toContain('Kinematics')
    for (const q of st.questions) {
      expect(q.topicName).toBeUndefined()
    }
    // Normal test progress is fully preserved.
    expect(st.config.count).toBe(10)
    expect(st.questions).toHaveLength(10)
    expect(st.questions[0].options).toEqual(['Alpha', 'Beta', 'Gamma', 'Delta'])
  })

  it('does NOT mask non-topic attempts (subject/mixed/official keep their labels)', async () => {
    const row = {
      id: `attempt-${++attemptSeq}`,
      guestId: GUEST,
      examId: 'exam-1',
      examLabel: 'CUET',
      title: 'CUET — Mixed Practice',
      topicId: null,
      subjectId: null,
      configJson: JSON.stringify({ count: 12, durationMin: 14, marksPerQuestion: 5, negativeMark: 1 }),
      questionIdsJson: JSON.stringify(['q-1', 'q-2']),
      answersJson: '{}',
      status: 'IN_PROGRESS',
      startedAt: new Date(),
      source: 'BANK',
      documentId: null,
      riisheTestId: null,
    }
    state.attempts.push(row)
    const res = await attemptRoute.GET(req(`http://localhost/api/attempts/${row.id}?guestId=${GUEST}`), ctx(row.id))
    const st = await res.json()
    expect(st.title).toBe('CUET — Mixed Practice')
    expect(st.questions[0].topicName).toBe('Kinematics')
  })
})

// ─── 10. Topic context restored after submission ─────────────────────────────
describe('topic context is restored after submission', () => {
  it('results reveal the original topic name, per-question labels and topic breakdown', async () => {
    const attempt = seedTopicAttempt({ durationMin: 30, startedAgoMin: 5 })
    const res = await attemptRoute.POST(
      req(`http://localhost/api/attempts/${attempt.id}`, 'POST', { guestId: GUEST, answers: { 'q-1': 1, 'q-2': 3 }, timeSpentSec: 600 }),
      ctx(attempt.id),
    )
    expect(res.status).toBe(200)

    const resultRes = await resultRoute.GET(req(`http://localhost/api/attempts/${attempt.id}/result?guestId=${GUEST}`), ctx(attempt.id))
    expect(resultRes.status).toBe(200)
    const dto = await resultRes.json()
    // Topic context is back.
    expect(dto.title).toContain('Kinematics')
    expect(dto.config.timingMode).toBe(TOPIC_PRACTICE_TIMING_MODE)
    expect(dto.config.durationMin).toBe(30)
    expect(dto.questions[0].topicName).toBe('Kinematics')
    expect(dto.perTopic.length).toBeGreaterThan(0)
    expect(dto.perTopic[0].name).toBe('Kinematics')
    // Server-authoritative scoring with the official marking scheme (+5 / −1).
    expect(dto.config.marksPerQuestion).toBe(5)
    expect(dto.config.negativeMark).toBe(1)
  })
})

// ─── 11. Ownership still enforced ─────────────────────────────────────────────
describe('attempt ownership is enforced', () => {
  it('refuses attempt state, submit, autosave and result access for a different guest', async () => {
    const attempt = seedTopicAttempt({ durationMin: 30, startedAgoMin: 1 })

    const st = await attemptRoute.GET(req(`http://localhost/api/attempts/${attempt.id}?guestId=${OTHER_GUEST}`), ctx(attempt.id))
    expect(st.status).toBe(404)

    const submit = await attemptRoute.POST(
      req(`http://localhost/api/attempts/${attempt.id}`, 'POST', { guestId: OTHER_GUEST, answers: {}, timeSpentSec: 10 }),
      ctx(attempt.id),
    )
    expect(submit.status).toBe(404)

    const autosave = await attemptRoute.PATCH(
      req(`http://localhost/api/attempts/${attempt.id}`, 'PATCH', { guestId: OTHER_GUEST, answers: { 'q-1': 0 } }),
      ctx(attempt.id),
    )
    expect(autosave.status).toBe(404)

    const result = await resultRoute.GET(req(`http://localhost/api/attempts/${attempt.id}/result?guestId=${OTHER_GUEST}`), ctx(attempt.id))
    expect(result.status).toBe(404)

    expect(state.attemptUpdates).toHaveLength(0)
  })
})

// ─── 12. Timeout + autosave + idempotent submission ──────────────────────────
describe('timeout, autosave and idempotent submission are preserved', () => {
  it('autosave merges valid answers, ignores foreign ids and out-of-range indexes', async () => {
    const attempt = seedTopicAttempt({ durationMin: 30, startedAgoMin: 1 })
    const res = await attemptRoute.PATCH(
      req(`http://localhost/api/attempts/${attempt.id}`, 'PATCH', { guestId: GUEST, answers: { 'q-1': 2, 'q-unknown': 1, 'q-2': 5 } }),
      ctx(attempt.id),
    )
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.ok).toBe(true)
    const stored = JSON.parse((attempt.answersJson as string))
    expect(stored['q-1']).toBe(2)
    expect(stored['q-unknown']).toBeUndefined()
    expect(stored['q-2']).toBeUndefined()
  })

  it('auto-submits TIMED_OUT after the custom duration + grace (server-authoritative)', async () => {
    // 30-minute attempt started 33 minutes ago — beyond 30 min + 2 min grace.
    const attempt = seedTopicAttempt({ durationMin: 30, startedAgoMin: 33, answered: { 'q-1': 0 } })
    const res = await attemptRoute.GET(req(`http://localhost/api/attempts/${attempt.id}?guestId=${GUEST}`), ctx(attempt.id))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.redirect).toBe('result')
    expect(attempt.status).toBe('TIMED_OUT')
    // q-1 answered correctly (correctIndex 0): score = 1×5, max = 10×5.
    expect(attempt.score).toBe(5)
    expect(attempt.maxScore).toBe(50)
  })

  it('manual submission inside the window scores SUBMITTED; duplicates are idempotent', async () => {
    const attempt = seedTopicAttempt({ durationMin: 60, startedAgoMin: 2 })
    const res = await attemptRoute.POST(
      req(`http://localhost/api/attempts/${attempt.id}`, 'POST', { guestId: GUEST, answers: { 'q-1': 0, 'q-2': 0 }, timeSpentSec: 90 }),
      ctx(attempt.id),
    )
    expect(res.status).toBe(200)
    expect(attempt.status).toBe('SUBMITTED')
    // q-1 correct (correctIndex 0, +5), q-2 wrong (−1) with the official marking scheme.
    expect(attempt.score).toBe(4)
    expect(attempt.maxScore).toBe(50)
    expect(attempt.correctCount).toBe(1)
    expect(attempt.wrongCount).toBe(1)

    const dupe = await attemptRoute.POST(
      req(`http://localhost/api/attempts/${attempt.id}`, 'POST', { guestId: GUEST, answers: { 'q-1': 0, 'q-2': 0 }, timeSpentSec: 90 }),
      ctx(attempt.id),
    )
    expect(dupe.status).toBe(200)
    const dupeBody = await dupe.json()
    expect(dupeBody.duplicate).toBe(true)
    expect(state.attemptUpdates).toHaveLength(1) // no re-scoring happened
  })

  it('a manual submission after the window is marked TIMED_OUT, not SUBMITTED', async () => {
    const attempt = seedTopicAttempt({ durationMin: 30, startedAgoMin: 33 })
    const res = await attemptRoute.POST(
      req(`http://localhost/api/attempts/${attempt.id}`, 'POST', { guestId: GUEST, answers: { 'q-1': 1 }, timeSpentSec: 2000 }),
      ctx(attempt.id),
    )
    expect(res.status).toBe(200)
    expect(attempt.status).toBe('TIMED_OUT')
    expect(attempt.timeSpentSec).toBeLessThanOrEqual(30 * 60 + 120)
  })
})

// ─── Pure helper contract ─────────────────────────────────────────────────────
describe('exam-lock helper contract', () => {
  it('isTopicPracticeDuration accepts exactly the four presets', () => {
    expect(isTopicPracticeDuration(30)).toBe(true)
    expect(isTopicPracticeDuration(60)).toBe(true)
    expect(isTopicPracticeDuration(90)).toBe(true)
    expect(isTopicPracticeDuration(120)).toBe(true)
    for (const bad of [45, 0, -60, 60.5, '60', null, undefined]) {
      expect(isTopicPracticeDuration(bad)).toBe(false)
    }
  })

  it('locking applies only to in-progress BANK topic attempts', () => {
    expect(isLockedTopicPractice({ topicId: 'topic-1', source: 'BANK', status: 'IN_PROGRESS' })).toBe(true)
    expect(isLockedTopicPractice({ topicId: 'topic-1', source: 'BANK', status: 'SUBMITTED' })).toBe(false)
    expect(isLockedTopicPractice({ topicId: 'topic-1', source: 'RIISHE', status: 'IN_PROGRESS' })).toBe(false)
    expect(isLockedTopicPractice({ topicId: null, source: 'BANK', status: 'IN_PROGRESS' })).toBe(false)
    expect(isLockedTopicPractice({ topicId: '', source: 'BANK', status: 'IN_PROGRESS' })).toBe(false)
  })

  it('runnerTitleFor and stripQuestionTopicNames mask only locked attempts', () => {
    const locked = { topicId: 'topic-1', source: 'BANK', status: 'IN_PROGRESS' }
    const open = { topicId: null, source: 'BANK', status: 'IN_PROGRESS' }
    expect(runnerTitleFor(locked, 'Kinematics — Topic Practice')).toBe(LOCKED_TOPIC_TEST_TITLE)
    expect(runnerTitleFor(open, 'CUET — Mixed Practice')).toBe('CUET — Mixed Practice')
    const questions = [{ id: 'q-1', topicName: 'Kinematics' }, { id: 'q-2', topicName: undefined }]
    expect(stripQuestionTopicNames(questions, locked).every(q => q.topicName === undefined)).toBe(true)
    expect(stripQuestionTopicNames(questions, open)).toEqual(questions)
  })
})
