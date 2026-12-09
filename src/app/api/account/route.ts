import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { z } from 'zod'
import { deleteStoredFile } from '@/lib/riishe/pipeline'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const bodySchema = z.object({
  guestId: z.string().min(8).max(64),
})

/**
 * DELETE — privacy control: permanently delete everything this guest owns
 * (uploads on disk, documents, analyses, practice sets, questions, attempts,
 * explanations and chat turns). Called from Settings with an explicit
 * confirmation. The guest identity itself stays on the device until the
 * student resets their session locally.
 */
export async function DELETE(req: NextRequest) {
  try {
    const parsed = bodySchema.safeParse(await req.json())
    if (!parsed.success) return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
    const { guestId } = parsed.data

    // Files first (they live outside the DB cascade)
    const docs = await db.studyDocument.findMany({
      where: { guestId },
      select: { id: true, storedPath: true },
    })
    await Promise.all(docs.map(d => deleteStoredFile(d.storedPath)))

    const attemptIds = await db.attempt.findMany({
      where: { guestId },
      select: { id: true },
    })

    const [explanationsDeleted, chatDeleted, mistakesDeleted, actionsDeleted, planDeleted, revisionDeleted, masteryDeleted, academicMasteryDeleted, twinSnapshotsDeleted, proofsDeleted, documentMappingsDeleted, simulationRunsDeleted, fpGoalsDeleted, fpRequirementsDeleted, fpTrajectoriesDeleted, fpEventsDeleted, workforceReviewsDeleted, studioDeleted, researchDeleted, candidatesDeleted, attemptsDeleted, testsDeleted, docsDeleted] = await db.$transaction([
      db.riisheExplanation.deleteMany({ where: { attemptId: { in: attemptIds.map(a => a.id) } } }),
      db.riisheChatTurn.deleteMany({ where: { guestId } }),
      // Phase 3B: learning rows reference attempts by plain FKs — purge them
      // before the attempts they cite.
      db.mistakeRecord.deleteMany({ where: { guestId } }),
      db.learningAction.deleteMany({ where: { guestId } }),
      db.studyPlanTask.deleteMany({ where: { guestId } }),
      db.revisionScheduleItem.deleteMany({ where: { guestId } }),
      db.topicMastery.deleteMany({ where: { guestId } }),
      // LEARNING-INTELLIGENCE-FOUNDATION-1: academic mastery erases with the guest scope.
      db.academicTopicMastery.deleteMany({ where: { guestId } }),
      // LEARNING-DIGITAL-TWIN-1: verified twin snapshots erase with the guest scope.
      db.learningTwinSnapshot.deleteMany({ where: { guestId } }),
      // PROOF-OF-MASTERY-AND-ABILITY-1: proof records erase with the guest scope.
      db.learningProof.deleteMany({ where: { guestId } }),
      // PORTABLE-LEARNING-PASSPORT-1: the passport share-consent row erases
      // with the guest scope (one row per guest identity).
      db.learningPassportShare.deleteMany({ where: { guestId } }),
      // RIISHE-PERSONAL-LEARNING-INTELLIGENCE-1: document mappings erase with
      // the guest scope (before the documents they reference by plain ref).
      db.documentTopicMapping.deleteMany({ where: { guestId } }),
      // SIMULATION-UNIVERSE-1: scenario run history erases with the guest scope.
      db.simulationRun.deleteMany({ where: { guestId } }),
      // BEAN-FUTUREPATH-1: stated goals, requirements, trajectory versions and
      // the goal event log are purged with the rest of the guest rows.
      db.futurePathGoalEvent.deleteMany({ where: { guestId } }),
      db.futurePathTrajectory.deleteMany({ where: { guestId } }),
      db.futurePathRequirement.deleteMany({ where: { guestId } }),
      db.futurePathGoal.deleteMany({ where: { guestId } }),
      // COORDINATED-AI-EDUCATION-WORKFORCE-1: study-review rows erase with the
      // guest scope (claimed rows delete with the account by studentId; these
      // are the unclaimed guest-identity rows).
      db.workforceStudyReview.deleteMany({ where: { guestId } }),
      // Phase 3F: Studio activity records (self-contained rows — no orphans).
      db.riisheStudioActivity.deleteMany({ where: { guestId } }),
      // Deep-research rows are guest-owned with a plain studentId claim path.
      db.researchSession.deleteMany({ where: { guestId } }),
      db.researchPyqCandidate.deleteMany({ where: { guestId } }),
      db.attempt.deleteMany({ where: { guestId } }),
      db.riisheTest.deleteMany({ where: { guestId } }),
      db.studyDocument.deleteMany({ where: { guestId } }),
    ])

    return NextResponse.json({
      ok: true,
      deleted: {
        documents: docsDeleted.count,
        tests: testsDeleted.count,
        attempts: attemptsDeleted.count,
        explanations: explanationsDeleted.count,
        chatTurns: chatDeleted.count,
        files: docs.length,
        learningRows: mistakesDeleted.count + actionsDeleted.count + planDeleted.count + revisionDeleted.count + masteryDeleted.count + academicMasteryDeleted.count + twinSnapshotsDeleted.count + proofsDeleted.count + documentMappingsDeleted.count + simulationRunsDeleted.count + fpGoalsDeleted.count + fpRequirementsDeleted.count + fpTrajectoriesDeleted.count + fpEventsDeleted.count,
        studioActivities: studioDeleted.count,
        researchSessions: researchDeleted.count,
        researchCandidates: candidatesDeleted.count,
      },
    })
  } catch (err) {
    console.error('[api/account DELETE]', err)
    return NextResponse.json({ error: 'Could not delete your data — please try again.' }, { status: 500 })
  }
}
