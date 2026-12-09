import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireStudent } from '@/lib/auth'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const EXPORT_VERSION = 'bean-export-v2'

/** Parse a stored JSON column for the export; keep the raw string if invalid. */
function jsonish(raw: string | null | undefined): unknown {
  if (!raw) return null
  try {
    return JSON.parse(raw)
  } catch {
    return raw
  }
}

// GET — download everything the signed-in student owns as one JSON file.
// Privacy export: no passwordHash, no file bytes, no server-side paths —
// metadata only for documents. Ownership = studentId (claimed guest rows are
// covered automatically once claimed).
export async function GET(_req: NextRequest) {
  const student = await requireStudent()
  if (!student) {
    return NextResponse.json({ error: 'Sign in to export your data.' }, { status: 401 })
  }

  try {
    const [profile, goals, attempts, documents, tests, chatTurns, masteryRows, planTasks, revisionItems, mistakeRows, actionRows, academicMasteryRows, twinSnapshotRows, proofRows, documentMappingRows, simulationRuns, studioActivities, researchSessions, researchCandidates, teacherProfile, classesTaught, bookings, reviewsWritten, complaintsFiled, appealsFiled, memberships, careerProfile, careerSkills, careerProjects, careerCredentials, careerApplications, legalAcceptances, consentRecords, oauthIdentities, ciTeacherReports, ciStudentSummaries, ciDisputes, tisPlanItems, tisSnapshots, tisAuditEvents, fpGoalRows, fpRequirementRows, fpTrajectoryRows, fpEventRows, researchAuditRows, workforceReviewRows, workforceAuditRows] = await Promise.all([
      db.student.findUnique({
        where: { id: student.id },
        select: {
          id: true,
          email: true,
          displayName: true,
          learningLevel: true,
          interestsJson: true,
          preferencesJson: true,
          signupIntent: true,
          ageBand: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      db.studyGoal.findMany({
        where: { studentId: student.id },
        orderBy: { createdAt: 'desc' },
        select: { id: true, title: true, examId: true, topicId: true, targetDate: true, status: true, createdAt: true, updatedAt: true },
      }),
      db.attempt.findMany({
        where: { studentId: student.id },
        orderBy: { startedAt: 'desc' },
        select: {
          id: true, title: true, examLabel: true, status: true, score: true, maxScore: true,
          correctCount: true, wrongCount: true, skippedCount: true, startedAt: true, submittedAt: true,
        },
      }),
      db.studyDocument.findMany({
        where: { studentId: student.id },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true, title: true, originalName: true, mimeType: true, fileSize: true, pageCount: true,
          status: true, statusDetail: true, examLabel: true, subjectLabel: true, topicLabel: true,
          createdAt: true, updatedAt: true,
        },
      }),
      db.riisheTest.findMany({
        where: { studentId: student.id },
        orderBy: { createdAt: 'desc' },
        select: { id: true, title: true, status: true, requestedCount: true, createdAt: true },
      }),
      db.riisheChatTurn.findMany({
        where: { studentId: student.id },
        orderBy: { createdAt: 'asc' },
        // Phase 3D: the per-turn teaching preference exports with the turn.
        select: { role: true, content: true, createdAt: true, documentId: true, tutorMode: true, responseLanguage: true },
      }),
      // Phase 3B: personal learning intelligence state exports with everything else.
      db.topicMastery.findMany({
        where: { studentId: student.id },
        orderBy: { computedAt: 'desc' },
        select: { topicName: true, examLabel: true, status: true, accuracy: true, evidenceQuestions: true, attemptCount: true, statusReason: true, lastActivityAt: true, computedAt: true },
      }),
      db.studyPlanTask.findMany({
        where: { studentId: student.id },
        orderBy: { createdAt: 'desc' },
        select: { planDate: true, kind: true, title: true, topicName: true, estimatedMinutes: true, priority: true, rationale: true, status: true, completedAt: true, createdAt: true },
      }),
      db.revisionScheduleItem.findMany({
        where: { studentId: student.id },
        orderBy: { nextDueAt: 'asc' },
        select: { topicName: true, examLabel: true, intervalDays: true, repetitions: true, lapses: true, lastOutcome: true, lastReviewedAt: true, nextDueAt: true, misconceptionFlag: true },
      }),
      db.mistakeRecord.findMany({
        where: { studentId: student.id },
        orderBy: { createdAt: 'desc' },
        select: { source: true, topicName: true, chosenIndex: true, correctIndex: true, snapshotJson: true, category: true, categoryReason: true, studentTag: true, note: true, createdAt: true },
      }),
      db.learningAction.findMany({
        where: { studentId: student.id },
        orderBy: { updatedAt: 'desc' },
        select: { actionKey: true, type: true, title: true, reason: true, status: true, snoozedUntil: true, resolvedAt: true, outcomeJson: true, updatedAt: true },
      }),
      // LEARNING-INTELLIGENCE-FOUNDATION-1: academic topic mastery exports too
      // (same deterministic semantics as exam mastery, separate catalogue).
      db.academicTopicMastery.findMany({
        where: { studentId: student.id },
        orderBy: { computedAt: 'desc' },
        select: { topicName: true, courseLabel: true, status: true, accuracy: true, evidenceQuestions: true, attemptCount: true, statusReason: true, lastActivityAt: true, computedAt: true },
      }),
      // LEARNING-DIGITAL-TWIN-1: verified twin snapshots export with the rest of
      // the learner's state (scope, version chain, fingerprint and the full
      // deterministic state — no opaque blobs).
      db.learningTwinSnapshot.findMany({
        where: { studentId: student.id },
        orderBy: { computedAt: 'desc' },
        select: { domain: true, scopeKey: true, scopeLabel: true, twinSchemaVersion: true, twinAlgorithmVersion: true, version: true, stateJson: true, stateFingerprint: true, previousFingerprint: true, computedAt: true },
      }),
      // PROOF-OF-MASTERY-AND-ABILITY-1: proof records export with the rest of
      // the learner's state (frozen claim + integrity hash + lifecycle status —
      // verification links are hashes, never exported raw).
      db.learningProof.findMany({
        where: { studentId: student.id },
        orderBy: { issuedAt: 'desc' },
        select: { domain: true, nodeId: true, nodeLabel: true, scopeKey: true, scopeLabel: true, kind: true, status: true, proofSchemaVersion: true, eligibilityAlgorithmVersion: true, claimJson: true, contentHash: true, evidenceComputedAt: true, issuedAt: true, revokedAt: true, supersededByProofId: true, sharedAt: true },
      }),
      // RIISHE-PERSONAL-LEARNING-INTELLIGENCE-1: document→curriculum mappings
      // export with the rest of the learner's state — truth status, origin
      // provenance, evidence locators and the full lifecycle history.
      db.documentTopicMapping.findMany({
        where: { studentId: student.id },
        orderBy: { createdAt: 'desc' },
        select: { domain: true, documentId: true, documentTitle: true, documentContentHash: true, nodeId: true, targetLabel: true, scopeKey: true, scopeLabel: true, status: true, origin: true, suggestedBy: true, originNote: true, evidenceKind: true, evidencePagesJson: true, evidenceLocator: true, evidenceTextDigest: true, createdAt: true, updatedAt: true, confirmedAt: true, verifiedAt: true, rejectedAt: true, rejectReason: true, revokedAt: true, revokedReason: true, staleReason: true, staleFormerStatus: true, supersedesMappingId: true },
      }),
      // SIMULATION-UNIVERSE-1: scenario runs export with the rest of the
      // learner's state — lifecycle status, recorded decisions (learner
      // evidence) and the server-computed outcome. Decision-quality data only;
      // never mastery data.
      db.simulationRun.findMany({
        where: { studentId: student.id },
        orderBy: { startedAt: 'desc' },
        select: { scenarioId: true, scenarioVersion: true, decisionCount: true, status: true, decisionsJson: true, resultJson: true, startedAt: true, updatedAt: true, completedAt: true },
      }),
      // Phase 3F: Studio activity history exports with everything else —
      // kind/topic/status context plus the learner evidence (snapshots are
      // self-study content, never mastery data).
      db.riisheStudioActivity.findMany({
        where: { studentId: student.id },
        orderBy: { updatedAt: 'desc' },
        select: {
          id: true, kind: true, topic: true, status: true, grounding: true, documentTitle: true,
          responseLanguage: true, activityVersion: true, progressJson: true, responsesJson: true,
          resultJson: true, createdAt: true, updatedAt: true, completedAt: true,
        },
      }),
      // Deep-research history (claimed rows carry a plain studentId).
      db.researchSession.findMany({
        where: { studentId: student.id },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true, title: true, kind: true, status: true, statusDetail: true,
          inputJson: true, findingsJson: true, summaryJson: true, createdAt: true,
        },
      }),
      db.researchPyqCandidate.findMany({
        where: { studentId: student.id },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true, status: true, examSlug: true, examLabel: true, stageLabel: true,
          subjectLabel: true, topicLabel: true, year: true, questionNumber: true, paperTitle: true,
          sourceUrl: true, sourceTitle: true, createdAt: true,
        },
      }),
      // Teacher identity + teaching data (one account can be student AND teacher).
      db.teacherProfile.findUnique({
        where: { studentId: student.id },
        select: {
          id: true, teachingName: true, headline: true, bio: true, subjectsJson: true,
          levelsJson: true, languagesJson: true, qualificationsText: true, experienceYears: true,
          portfolioUrl: true, verificationStatus: true, isPublished: true, createdAt: true, updatedAt: true,
        },
      }),
      db.classSession.findMany({
        where: { teacherProfile: { studentId: student.id } },
        orderBy: { startsAt: 'desc' },
        select: {
          id: true, title: true, subject: true, targetLevel: true, language: true,
          durationMinutes: true, startsAt: true, timeZone: true, capacity: true,
          bookedCount: true, status: true, createdAt: true,
        },
      }),
      db.classBooking.findMany({
        where: { studentId: student.id },
        orderBy: { bookedAt: 'desc' },
        select: { id: true, classSessionId: true, status: true, bookedAt: true, cancelledAt: true, attendanceMarkedAt: true },
      }),
      db.classReview.findMany({
        where: { studentId: student.id },
        orderBy: { createdAt: 'desc' },
        select: { id: true, classSessionId: true, rating: true, title: true, reviewText: true, showDisplayName: true, status: true, createdAt: true },
      }),
      db.teachComplaint.findMany({
        where: { complainantId: student.id },
        orderBy: { createdAt: 'desc' },
        select: { id: true, category: true, subject: true, status: true, createdAt: true },
      }),
      db.teachAppeal.findMany({
        where: { appellantId: student.id },
        orderBy: { createdAt: 'desc' },
        select: { id: true, targetType: true, targetId: true, reason: true, status: true, createdAt: true },
      }),
      db.organizationMembership.findMany({
        where: { studentId: student.id },
        select: { id: true, organizationId: true, role: true, status: true, activatedAt: true, createdAt: true },
      }),
      // Career workspace.
      db.careerProfile.findUnique({
        where: { studentId: student.id },
        select: { id: true, headline: true, summary: true, preferredRoleTypes: true, preferredSkills: true, preferredLocations: true, workModes: true, visibility: true, updatedAt: true },
      }),
      db.studentCareerSkill.findMany({ where: { studentId: student.id }, orderBy: { position: 'asc' }, select: { id: true, skillName: true, proficiency: true, description: true, verificationLabel: true, sourceRef: true, position: true } }),
      db.careerProject.findMany({ where: { studentId: student.id }, orderBy: { createdAt: 'desc' }, select: { id: true, title: true, description: true, category: true, skillsUsed: true, projectUrl: true, startsAt: true, endsAt: true, visibility: true, status: true } }),
      db.careerCredential.findMany({ where: { studentId: student.id }, select: { id: true, credentialName: true, credentialDescription: true, issuerOrganizationId: true, issuedDate: true, expiryDate: true, status: true } }),
      db.careerApplication.findMany({ where: { studentId: student.id }, orderBy: { submittedAt: 'desc' }, select: { id: true, opportunityId: true, status: true, submittedAt: true } }),
      // Legal acceptance history and purpose-specific consents (evidence trail).
      db.legalAcceptance.findMany({
        where: { studentId: student.id },
        orderBy: { acceptedAt: 'desc' },
        select: { id: true, document: true, version: true, acceptedAt: true },
      }),
      db.consentRecord.findMany({
        where: { studentId: student.id },
        orderBy: { grantedAt: 'desc' },
        select: { id: true, purpose: true, granted: true, grantedAt: true, withdrawnAt: true },
      }),
      // Linked OAuth identities (metadata only — no tokens exist).
      db.oAuthIdentity.findMany({
        where: { studentId: student.id },
        select: { id: true, provider: true, subject: true, createdAt: true },
      }),
      // CI-1E: Classroom Intelligence — the teacher's own quality reports (all
      // versions; content included so the export is complete), the student's
      // class-level summaries, and any disputes this account filed.
      (async () => {
        const profileRow = await db.teacherProfile.findUnique({ where: { studentId: student.id }, select: { id: true } })
        if (!profileRow) return []
        return db.classroomEvaluationReport.findMany({
          where: { teacherProfileId: profileRow.id },
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            version: true,
            status: true,
            insufficientEvidence: true,
            requiresHumanReview: true,
            modelId: true,
            reportJson: true,
            createdAt: true,
            job: { select: { classSession: { select: { id: true, title: true, subject: true, startsAt: true } } } },
          },
        })
      })(),
      db.classroomStudentSummary.findMany({
        where: { booking: { studentId: student.id } },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          summaryJson: true,
          createdAt: true,
          booking: { select: { classSession: { select: { id: true, title: true, subject: true, startsAt: true } } } },
        },
      }),
      db.classroomEvaluationDispute.findMany({
        where: { teacherId: student.id },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          status: true,
          findingsJson: true,
          resolution: true,
          resolutionNote: true,
          resolvedAt: true,
          createdAt: true,
          events: { orderBy: { createdAt: 'asc' }, select: { action: true, detail: true, actorRole: true, createdAt: true } },
        },
      }),
      // TIS-1: the teacher's own reteach-plan items for their classes.
      db.classroomReteachItem.findMany({
        where: { teacherStudentId: student.id },
        orderBy: { createdAt: 'desc' },
        select: { id: true, classSessionId: true, domain: true, topicRefId: true, topicLabel: true, position: true, note: true, status: true, createdAt: true, updatedAt: true, completedAt: true },
      }),
      // TIS-1: per-day aggregate snapshots of the teacher's classes (counts only).
      db.classroomEvidenceSnapshot.findMany({
        where: { classSession: { teacherProfile: { studentId: student.id } } },
        orderBy: { computedAt: 'desc' },
        select: { id: true, classSessionId: true, dayKey: true, computedAt: true, fingerprint: true },
      }),
      // TIS-1: audit events attributed to this account (actorId, no FK).
      db.teacherIntelAuditEvent.findMany({ where: { actorId: student.id }, orderBy: { createdAt: 'desc' } }),
      // BEAN-FUTUREPATH-1: the learner's stated goals, requirements, versioned
      // trajectories and the goal event log export with everything else. Every
      // field is learner-stated or derived deterministically from the learner's
      // own evidence — nothing is inferred.
      db.futurePathGoal.findMany({
        where: { studentId: student.id },
        orderBy: { createdAt: 'desc' },
        select: { id: true, title: true, motivation: true, outcomeNote: true, targetDate: true, domain: true, scopeKey: true, scopeLabel: true, status: true, createdAt: true, updatedAt: true, pausedAt: true, completedAt: true, archivedAt: true },
      }),
      db.futurePathRequirement.findMany({
        where: { studentId: student.id },
        orderBy: { createdAt: 'asc' },
        select: { goalId: true, domain: true, nodeId: true, refId: true, source: true, sortOrder: true, createdAt: true },
      }),
      db.futurePathTrajectory.findMany({
        where: { studentId: student.id },
        orderBy: [{ goalId: 'asc' }, { version: 'asc' }],
        select: { goalId: true, version: true, stateJson: true, stateFingerprint: true, previousFingerprint: true, changeSummaryJson: true, twinSchemaVersion: true, twinAlgorithmVersion: true, twinSnapshotVersion: true, twinStateFingerprint: true, computedAt: true },
      }),
      db.futurePathGoalEvent.findMany({
        where: { studentId: student.id },
        orderBy: { createdAt: 'desc' },
        select: { goalId: true, kind: true, detailJson: true, createdAt: true },
      }),
      // ERI-1: the account's own research consent actions and insight accesses
      // (actorId-scoped audit events; the export records them for transparency).
      db.researchAuditEvent.findMany({ where: { actorId: student.id }, orderBy: { createdAt: 'desc' } }),
      // CAEW-1: the account's own study-review rows and their audit trail.
      db.workforceStudyReview.findMany({ where: { studentId: student.id }, orderBy: { createdAt: 'desc' } }),
      db.workforceAuditEvent.findMany({ where: { actorId: student.id }, orderBy: { createdAt: 'desc' } }),
    ])

    if (!profile) {
      // Session pointed at a deleted account (should not happen — sessions cascade).
      return NextResponse.json({ error: 'Account not found — please sign in again.' }, { status: 401 })
    }

    const payload = {
      format: EXPORT_VERSION,
      exportedAt: new Date().toISOString(),
      student: {
        id: profile.id,
        email: profile.email,
        displayName: profile.displayName,
        learningLevel: profile.learningLevel,
        interests: jsonish(profile.interestsJson),
        preferences: jsonish(profile.preferencesJson),
        signupIntent: profile.signupIntent,
        ageBand: profile.ageBand,
        createdAt: profile.createdAt.toISOString(),
        updatedAt: profile.updatedAt.toISOString(),
      },
      goals: goals.map(g => ({
        id: g.id,
        title: g.title,
        examId: g.examId,
        topicId: g.topicId,
        targetDate: g.targetDate ? g.targetDate.toISOString() : null,
        status: g.status,
        createdAt: g.createdAt.toISOString(),
        updatedAt: g.updatedAt.toISOString(),
      })),
      attempts: attempts.map(a => ({
        id: a.id,
        title: a.title,
        examLabel: a.examLabel,
        status: a.status,
        score: a.score,
        maxScore: a.maxScore,
        correctCount: a.correctCount,
        wrongCount: a.wrongCount,
        skippedCount: a.skippedCount,
        startedAt: a.startedAt.toISOString(),
        submittedAt: a.submittedAt ? a.submittedAt.toISOString() : null,
      })),
      documents: documents.map(d => ({
        id: d.id,
        title: d.title,
        originalName: d.originalName,
        mimeType: d.mimeType,
        fileSize: d.fileSize,
        pageCount: d.pageCount,
        status: d.status,
        statusDetail: d.statusDetail,
        examLabel: d.examLabel,
        subjectLabel: d.subjectLabel,
        topicLabel: d.topicLabel,
        createdAt: d.createdAt.toISOString(),
        updatedAt: d.updatedAt.toISOString(),
      })),
      riisheTests: tests.map(t => ({
        id: t.id,
        title: t.title,
        status: t.status,
        requestedCount: t.requestedCount,
        createdAt: t.createdAt.toISOString(),
      })),
      riisheChatTurns: chatTurns.map(c => ({
        role: c.role,
        content: c.content,
        createdAt: c.createdAt.toISOString(),
        documentId: c.documentId,
        // Phase 3D: null on user turns / legacy rows — exported verbatim.
        tutorMode: c.tutorMode,
        responseLanguage: c.responseLanguage,
      })),
      learning: {
        proofs: proofRows.map(p => ({
          domain: p.domain,
          nodeId: p.nodeId,
          nodeLabel: p.nodeLabel,
          scopeKey: p.scopeKey,
          scopeLabel: p.scopeLabel,
          kind: p.kind,
          status: p.status,
          proofSchemaVersion: p.proofSchemaVersion,
          eligibilityAlgorithmVersion: p.eligibilityAlgorithmVersion,
          contentHash: p.contentHash,
          claim: jsonish(p.claimJson),
          evidenceComputedAt: p.evidenceComputedAt.toISOString(),
          issuedAt: p.issuedAt.toISOString(),
          revokedAt: p.revokedAt ? p.revokedAt.toISOString() : null,
          supersededByProofId: p.supersededByProofId,
          sharedAt: p.sharedAt ? p.sharedAt.toISOString() : null,
        })),
        documentMappings: documentMappingRows.map(m => ({
          domain: m.domain,
          documentId: m.documentId,
          documentTitle: m.documentTitle,
          documentContentHash: m.documentContentHash,
          nodeId: m.nodeId,
          targetLabel: m.targetLabel,
          scopeKey: m.scopeKey,
          scopeLabel: m.scopeLabel,
          status: m.status,
          origin: m.origin,
          suggestedBy: m.suggestedBy,
          originNote: m.originNote,
          evidence: { kind: m.evidenceKind, pages: jsonish(m.evidencePagesJson), locator: m.evidenceLocator, textDigest: m.evidenceTextDigest },
          createdAt: m.createdAt.toISOString(),
          updatedAt: m.updatedAt.toISOString(),
          confirmedAt: m.confirmedAt ? m.confirmedAt.toISOString() : null,
          verifiedAt: m.verifiedAt ? m.verifiedAt.toISOString() : null,
          rejectedAt: m.rejectedAt ? m.rejectedAt.toISOString() : null,
          rejectReason: m.rejectReason,
          revokedAt: m.revokedAt ? m.revokedAt.toISOString() : null,
          revokedReason: m.revokedReason,
          staleReason: m.staleReason,
          staleFormerStatus: m.staleFormerStatus,
          supersedesMappingId: m.supersedesMappingId,
        })),
        simulationRuns: simulationRuns.map(r => ({
          scenarioId: r.scenarioId,
          scenarioVersion: r.scenarioVersion,
          decisionCount: r.decisionCount,
          status: r.status,
          decisions: jsonish(r.decisionsJson),
          outcome: jsonish(r.resultJson),
          startedAt: r.startedAt.toISOString(),
          updatedAt: r.updatedAt.toISOString(),
          completedAt: r.completedAt ? r.completedAt.toISOString() : null,
        })),
        twinSnapshots: twinSnapshotRows.map(ts => ({
          domain: ts.domain,
          scopeKey: ts.scopeKey,
          scopeLabel: ts.scopeLabel,
          twinSchemaVersion: ts.twinSchemaVersion,
          twinAlgorithmVersion: ts.twinAlgorithmVersion,
          version: ts.version,
          stateFingerprint: ts.stateFingerprint,
          previousFingerprint: ts.previousFingerprint,
          state: jsonish(ts.stateJson),
          computedAt: ts.computedAt.toISOString(),
        })),
        futurePathGoals: fpGoalRows.map(g => ({
          id: g.id,
          title: g.title,
          motivation: g.motivation,
          outcomeNote: g.outcomeNote,
          targetDate: g.targetDate ? g.targetDate.toISOString() : null,
          domain: g.domain,
          scopeKey: g.scopeKey,
          scopeLabel: g.scopeLabel,
          status: g.status,
          createdAt: g.createdAt.toISOString(),
          updatedAt: g.updatedAt.toISOString(),
          pausedAt: g.pausedAt ? g.pausedAt.toISOString() : null,
          completedAt: g.completedAt ? g.completedAt.toISOString() : null,
          archivedAt: g.archivedAt ? g.archivedAt.toISOString() : null,
        })),
        futurePathRequirements: fpRequirementRows.map(r => ({
          goalId: r.goalId,
          domain: r.domain,
          nodeId: r.nodeId,
          refId: r.refId,
          source: r.source,
          sortOrder: r.sortOrder,
          createdAt: r.createdAt.toISOString(),
        })),
        futurePathTrajectories: fpTrajectoryRows.map(t => ({
          goalId: t.goalId,
          version: t.version,
          state: jsonish(t.stateJson),
          stateFingerprint: t.stateFingerprint,
          previousFingerprint: t.previousFingerprint,
          changeSummary: jsonish(t.changeSummaryJson),
          twinSchemaVersion: t.twinSchemaVersion,
          twinAlgorithmVersion: t.twinAlgorithmVersion,
          twinSnapshotVersion: t.twinSnapshotVersion,
          twinStateFingerprint: t.twinStateFingerprint,
          computedAt: t.computedAt.toISOString(),
        })),
        futurePathGoalEvents: fpEventRows.map(e => ({
          goalId: e.goalId,
          kind: e.kind,
          detail: jsonish(e.detailJson),
          createdAt: e.createdAt.toISOString(),
        })),
        academicMastery: academicMasteryRows.map(am => ({
          topicName: am.topicName,
          courseLabel: am.courseLabel,
          status: am.status,
          accuracy: am.accuracy,
          evidenceQuestions: am.evidenceQuestions,
          attemptCount: am.attemptCount,
          statusReason: am.statusReason,
          lastActivityAt: am.lastActivityAt ? am.lastActivityAt.toISOString() : null,
          computedAt: am.computedAt.toISOString(),
        })),
        mastery: masteryRows.map(m => ({
          topicName: m.topicName,
          examLabel: m.examLabel,
          status: m.status,
          accuracy: m.accuracy,
          evidenceQuestions: m.evidenceQuestions,
          attemptCount: m.attemptCount,
          statusReason: m.statusReason,
          lastActivityAt: m.lastActivityAt ? m.lastActivityAt.toISOString() : null,
          computedAt: m.computedAt.toISOString(),
        })),
        planTasks: planTasks.map(p => ({
          planDate: p.planDate,
          kind: p.kind,
          title: p.title,
          topicName: p.topicName,
          estimatedMinutes: p.estimatedMinutes,
          priority: p.priority,
          rationale: p.rationale,
          status: p.status,
          completedAt: p.completedAt ? p.completedAt.toISOString() : null,
          createdAt: p.createdAt.toISOString(),
        })),
        revisionSchedule: revisionItems.map(r => ({
          topicName: r.topicName,
          examLabel: r.examLabel,
          intervalDays: r.intervalDays,
          repetitions: r.repetitions,
          lapses: r.lapses,
          lastOutcome: r.lastOutcome,
          lastReviewedAt: r.lastReviewedAt ? r.lastReviewedAt.toISOString() : null,
          nextDueAt: r.nextDueAt.toISOString(),
          misconceptionFlag: r.misconceptionFlag,
        })),
        mistakes: mistakeRows.map(m => ({
          source: m.source,
          topicName: m.topicName,
          chosenIndex: m.chosenIndex,
          correctIndex: m.correctIndex,
          snapshot: jsonish(m.snapshotJson),
          category: m.category,
          categoryReason: m.categoryReason,
          studentTag: m.studentTag,
          note: m.note,
          createdAt: m.createdAt.toISOString(),
        })),
        actions: actionRows.map(a => ({
          actionKey: a.actionKey,
          type: a.type,
          title: a.title,
          reason: a.reason,
          status: a.status,
          snoozedUntil: a.snoozedUntil ? a.snoozedUntil.toISOString() : null,
          resolvedAt: a.resolvedAt ? a.resolvedAt.toISOString() : null,
          outcome: jsonish(a.outcomeJson),
          updatedAt: a.updatedAt.toISOString(),
        })),
      },
      // Phase 3F: persisted Riishe Studio activities (self-study history).
      studioActivities: studioActivities.map(s => ({
        id: s.id,
        kind: s.kind,
        topic: s.topic,
        status: s.status,
        grounding: s.grounding,
        documentTitle: s.documentTitle,
        responseLanguage: s.responseLanguage,
        activityVersion: s.activityVersion,
        progress: jsonish(s.progressJson),
        responses: jsonish(s.responsesJson),
        result: jsonish(s.resultJson),
        createdAt: s.createdAt.toISOString(),
        updatedAt: s.updatedAt.toISOString(),
        completedAt: s.completedAt ? s.completedAt.toISOString() : null,
      })),
      // Deep-research history (claimed rows carry a plain studentId).
      research: researchSessions.map(r => ({
        id: r.id,
        title: r.title,
        kind: r.kind,
        status: r.status,
        statusDetail: r.statusDetail,
        input: jsonish(r.inputJson),
        findings: jsonish(r.findingsJson),
        summary: jsonish(r.summaryJson),
        createdAt: r.createdAt.toISOString(),
      })),
      researchCandidates: researchCandidates.map(c => ({
        id: c.id,
        status: c.status,
        examSlug: c.examSlug,
        examLabel: c.examLabel,
        stageLabel: c.stageLabel,
        subjectLabel: c.subjectLabel,
        topicLabel: c.topicLabel,
        year: c.year,
        questionNumber: c.questionNumber,
        paperTitle: c.paperTitle,
        sourceUrl: c.sourceUrl,
        sourceTitle: c.sourceTitle,
        createdAt: c.createdAt.toISOString(),
      })),
      // Teacher identity + teaching data (one account can be student AND teacher).
      teacherProfile: teacherProfile
        ? {
            id: teacherProfile.id,
            teachingName: teacherProfile.teachingName,
            headline: teacherProfile.headline,
            bio: teacherProfile.bio,
            subjects: jsonish(teacherProfile.subjectsJson),
            levels: jsonish(teacherProfile.levelsJson),
            languages: jsonish(teacherProfile.languagesJson),
            qualificationsText: teacherProfile.qualificationsText,
            experienceYears: teacherProfile.experienceYears,
            portfolioUrl: teacherProfile.portfolioUrl,
            verificationStatus: teacherProfile.verificationStatus,
            isPublished: teacherProfile.isPublished,
            createdAt: teacherProfile.createdAt.toISOString(),
            updatedAt: teacherProfile.updatedAt.toISOString(),
          }
        : null,
      classesTaught: classesTaught.map(c => ({
        id: c.id,
        title: c.title,
        subject: c.subject,
        targetLevel: c.targetLevel,
        language: c.language,
        durationMinutes: c.durationMinutes,
        startsAt: c.startsAt.toISOString(),
        timeZone: c.timeZone,
        capacity: c.capacity,
        bookedCount: c.bookedCount,
        status: c.status,
        createdAt: c.createdAt.toISOString(),
      })),
      bookings: bookings.map(b => ({
        id: b.id,
        classSessionId: b.classSessionId,
        status: b.status,
        bookedAt: b.bookedAt.toISOString(),
        cancelledAt: b.cancelledAt ? b.cancelledAt.toISOString() : null,
        attendanceMarkedAt: b.attendanceMarkedAt ? b.attendanceMarkedAt.toISOString() : null,
      })),
      reviewsWritten: reviewsWritten.map(r => ({
        id: r.id,
        classSessionId: r.classSessionId,
        rating: r.rating,
        title: r.title,
        reviewText: r.reviewText,
        showDisplayName: r.showDisplayName,
        status: r.status,
        createdAt: r.createdAt.toISOString(),
      })),
      complaintsFiled: complaintsFiled.map(c => ({
        id: c.id,
        category: c.category,
        subject: c.subject,
        status: c.status,
        createdAt: c.createdAt.toISOString(),
      })),
      appealsFiled: appealsFiled.map(a => ({
        id: a.id,
        targetType: a.targetType,
        targetId: a.targetId,
        reason: a.reason,
        status: a.status,
        createdAt: a.createdAt.toISOString(),
      })),
      institutionMemberships: memberships.map(m => ({
        id: m.id,
        organizationId: m.organizationId,
        role: m.role,
        status: m.status,
        activatedAt: m.activatedAt ? m.activatedAt.toISOString() : null,
        createdAt: m.createdAt.toISOString(),
      })),
      career: {
        profile: careerProfile
          ? {
              id: careerProfile.id,
              headline: careerProfile.headline,
              summary: careerProfile.summary,
              preferredRoleTypes: jsonish(careerProfile.preferredRoleTypes),
              preferredSkills: jsonish(careerProfile.preferredSkills),
              preferredLocations: jsonish(careerProfile.preferredLocations),
              workModes: jsonish(careerProfile.workModes),
              visibility: careerProfile.visibility,
              updatedAt: careerProfile.updatedAt.toISOString(),
            }
          : null,
        skills: careerSkills.map(s => ({
          id: s.id,
          skillName: s.skillName,
          proficiency: s.proficiency,
          description: s.description,
          verificationLabel: s.verificationLabel,
          sourceRef: s.sourceRef,
          position: s.position,
        })),
        projects: careerProjects.map(p => ({
          id: p.id,
          title: p.title,
          description: p.description,
          category: p.category,
          skillsUsed: jsonish(p.skillsUsed),
          projectUrl: p.projectUrl,
          startsAt: p.startsAt ? p.startsAt.toISOString() : null,
          endsAt: p.endsAt ? p.endsAt.toISOString() : null,
          visibility: p.visibility,
          status: p.status,
        })),
        credentials: careerCredentials.map(c => ({
          id: c.id,
          credentialName: c.credentialName,
          credentialDescription: c.credentialDescription,
          issuerOrganizationId: c.issuerOrganizationId,
          issuedDate: c.issuedDate.toISOString(),
          expiryDate: c.expiryDate ? c.expiryDate.toISOString() : null,
          status: c.status,
        })),
        applications: careerApplications.map(a => ({
          id: a.id,
          opportunityId: a.opportunityId,
          status: a.status,
          submittedAt: a.submittedAt.toISOString(),
        })),
      },
      // Legal acceptance history and purpose-specific consents (evidence trail).
      legalAcceptances: legalAcceptances.map(l => ({
        id: l.id,
        document: l.document,
        version: l.version,
        acceptedAt: l.acceptedAt.toISOString(),
      })),
      consentRecords: consentRecords.map(c => ({
        id: c.id,
        purpose: c.purpose,
        granted: c.granted,
        grantedAt: c.grantedAt.toISOString(),
        withdrawnAt: c.withdrawnAt ? c.withdrawnAt.toISOString() : null,
      })),
      // Linked OAuth identities (metadata only — no OAuth tokens are stored).
      oauthIdentities: oauthIdentities.map(o => ({
        id: o.id,
        provider: o.provider,
        subject: o.subject,
        createdAt: o.createdAt.toISOString(),
      })),
      // CI-1E: Classroom Intelligence — full AI-evaluation data this account owns.
      classroomIntelligence: {
        note: 'Classroom Intelligence evaluations are advisory evidence only. Reports are private to you and authorised administrators; student summaries are class-level material shared with every attendee of that class.',
        teacherReports: ciTeacherReports.map(r => ({
          id: r.id,
          classTitle: r.job.classSession.title,
          classSubject: r.job.classSession.subject,
          classStartsAt: r.job.classSession.startsAt.toISOString(),
          version: r.version,
          status: r.status,
          insufficientEvidence: r.insufficientEvidence,
          requiresHumanReview: r.requiresHumanReview,
          engineId: r.modelId,
          report: jsonish(r.reportJson),
          createdAt: r.createdAt.toISOString(),
        })),
        classSummaries: ciStudentSummaries.map(s => ({
          id: s.id,
          classTitle: s.booking.classSession.title,
          classSubject: s.booking.classSession.subject,
          classStartsAt: s.booking.classSession.startsAt.toISOString(),
          summary: jsonish(s.summaryJson),
          createdAt: s.createdAt.toISOString(),
        })),
        disputesFiled: ciDisputes.map(d => ({
          id: d.id,
          status: d.status,
          findings: jsonish(d.findingsJson),
          resolution: d.resolution,
          resolutionNote: d.resolutionNote,
          resolvedAt: d.resolvedAt ? d.resolvedAt.toISOString() : null,
          createdAt: d.createdAt.toISOString(),
          history: d.events.map(e => ({ action: e.action, detail: e.detail, actorRole: e.actorRole, createdAt: e.createdAt.toISOString() })),
        })),
      },
      // TIS-1: Teacher Intelligence Studio — the teacher's own planning and
      // aggregate-snapshot records. Plan items are class-scoped; snapshots
      // carry counts only; audit events record the account's own actions.
      teacherIntelligenceStudio: {
        note: 'Reteach plan items are your own planning records for your classes. Snapshots contain class-level aggregate counts only — never any learner identity or per-learner state.',
        planItems: tisPlanItems.map(p => ({
          id: p.id,
          classSessionId: p.classSessionId,
          domain: p.domain,
          topicRefId: p.topicRefId,
          topicLabel: p.topicLabel,
          position: p.position,
          note: p.note,
          status: p.status,
          createdAt: p.createdAt.toISOString(),
          updatedAt: p.updatedAt.toISOString(),
          completedAt: p.completedAt ? p.completedAt.toISOString() : null,
        })),
        snapshots: tisSnapshots.map(sn => ({
          id: sn.id,
          classSessionId: sn.classSessionId,
          dayKey: sn.dayKey,
          computedAt: sn.computedAt.toISOString(),
          fingerprint: sn.fingerprint,
        })),
        auditEvents: tisAuditEvents.map(e => ({
          id: e.id,
          entityType: e.entityType,
          entityId: e.entityId,
          action: e.action,
          detail: e.detail,
          createdAt: e.createdAt.toISOString(),
        })),
      },
      // ERI-1: the account's own research-consent actions and research-insight
      // accesses. Consent rows themselves are already included under
      // consentRecords (purpose RESEARCH_LEARNING_EVIDENCE_SHARE); research
      // aggregates are never stored anywhere, so there is nothing else to export.
      educationResearch: {
        note: 'Audit events for your own research consent changes and research output accesses. Research aggregates are computed on demand and never stored, so no research dataset exists to export.',
        auditEvents: researchAuditRows.map(e => ({
          id: e.id,
          entityType: e.entityType,
          entityId: e.entityId,
          action: e.action,
          detail: e.detail,
          createdAt: e.createdAt.toISOString(),
        })),
      },
      // CAEW-1: your own study-review conferences (the validated payloads —
      // recommendations, provenance, uncertainty) and the workforce audit trail.
      workforceStudyReviews: {
        note: 'Your AI study-review conferences. Each payload is the validated review (recommendations with cited evidence, provenance and uncertainty) — never raw answers or mastery rows, which export under their own sections.',
        reviews: workforceReviewRows.map(r => ({
          id: r.id,
          domain: r.domain,
          scopeKey: r.scopeKey,
          scopeLabel: r.scopeLabel,
          status: r.status,
          payload: JSON.parse(r.payloadJson) as unknown,
          contentHash: r.contentHash,
          adapterId: r.adapterId,
          modelCallCount: r.modelCallCount,
          createdAt: r.createdAt.toISOString(),
        })),
        auditEvents: workforceAuditRows.map(e => ({
          id: e.id,
          entityType: e.entityType,
          entityId: e.entityId,
          action: e.action,
          detail: e.detail,
          createdAt: e.createdAt.toISOString(),
        })),
      },
    }

    const filename = `bean-export-${new Date().toISOString().slice(0, 10)}.json`
    return NextResponse.json(payload, {
      headers: {
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
      },
    })
  } catch (err) {
    console.error('[api/auth/account/export]', err)
    return NextResponse.json({ error: 'Could not build your export — please try again.' }, { status: 500 })
  }
}
