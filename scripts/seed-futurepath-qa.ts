// seed-futurepath-qa.ts — clearly-labelled QA fixture seeder for the BEAN
// FuturePath walkthrough (BEAN-FUTUREPATH-1).
//
// Purpose: genuine, reviewable browser evidence on an ISOLATED THROWAWAY
// database (never the developer or production DB). Run AFTER
// seed-learning-graph-qa.ts (which provides the labelled catalogue and real
// attempts for guest qa-graph-fixture-guest-01); this script adds only:
//   • one stated-only FuturePath goal (no scope — honest unmapped surface),
//   • one mapped FuturePath goal over the QA exam scope with requirements
//     spanning evidence states (strong / thin / not-assessed),
//   • the requirements are learner-stated rows only — the trajectory itself is
//     NOT seeded: it is computed by the real service pipeline on first detail
//     read in the browser (that pipeline is part of what the walkthrough proves).
//
// Cleanup (safe to delete):
//   DELETE FROM FuturePathGoal WHERE guestId LIKE 'qa-%';
//   DELETE FROM Exam WHERE slug = 'qa-graph-exam';
//
// Usage (isolated DB only):
//   DATABASE_URL="file:/tmp/bfp-qa.db" bunx prisma migrate deploy
//   DATABASE_URL="file:/tmp/bfp-qa.db" bun scripts/seed-learning-graph-qa.ts
//   DATABASE_URL="file:/tmp/bfp-qa.db" bun scripts/seed-futurepath-qa.ts

import { PrismaClient } from '@prisma/client'

const GUEST = 'qa-graph-fixture-guest-01'
const db = new PrismaClient()

async function main() {
  const statedOnly = await db.futurePathGoal.upsert({
    where: { id: 'qa-fp-stated-only' },
    update: {},
    create: {
      id: 'qa-fp-stated-only',
      guestId: GUEST,
      title: 'QA fixture: get better at explaining maths to others',
      motivation: 'QA fixture only — safe to delete',
      outcomeNote: null,
      targetDate: null,
      domain: null,
      scopeKey: null,
      scopeLabel: null,
      status: 'ACTIVE',
    },
  })

  const mapped = await db.futurePathGoal.upsert({
    where: { id: 'qa-fp-mapped' },
    update: {},
    create: {
      id: 'qa-fp-mapped',
      guestId: GUEST,
      title: 'QA fixture: master the QA Graph Course foundation topics',
      motivation: 'QA fixture only — safe to delete',
      outcomeNote: 'Strong mastery on every foundation topic',
      targetDate: new Date('2027-06-01T12:00:00.000Z'),
      domain: 'EXAM',
      scopeKey: 'qa-graph-exam',
      scopeLabel: 'QA Graph Course (functional testing)',
      status: 'ACTIVE',
    },
  })

  // Requirements over the REAL QA catalogue nodes (the exact ids/slugs the
  // graph QA seeder creates): linear-equations STRONG, circles THIN,
  // kinematics WEAK (repeat-gap + overdue revision), newtons-laws untouched
  // with no verified bank (honest NOT_ASSESSABLE / NO_INSTRUMENT).
  const reqs = [
    { nodeId: 'exam:qa-graph-exam:foundation:mathematics:algebra:linear-equations', refId: 'to_qag_linear_equations' },
    { nodeId: 'exam:qa-graph-exam:foundation:mathematics:geometry:circles', refId: 'to_qag_circles' },
    { nodeId: 'exam:qa-graph-exam:foundation:physics:mechanics:kinematics', refId: 'to_qag_kinematics' },
    { nodeId: 'exam:qa-graph-exam:foundation:physics:mechanics:newtons-laws', refId: 'to_qag_newtons_laws' },
  ]
  for (const [i, r] of reqs.entries()) {
    await db.futurePathRequirement.upsert({
      where: { id: `qa-fp-req-${i + 1}` },
      update: {},
      create: {
        id: `qa-fp-req-${i + 1}`,
        guestId: GUEST,
        goalId: mapped.id,
        domain: 'EXAM',
        nodeId: r.nodeId,
        refId: r.refId,
        source: 'LEARNER_STATED',
        sortOrder: i,
      },
    })
  }

  console.log('FuturePath QA fixtures ready:', { statedOnly: statedOnly.id, mapped: mapped.id, requirements: reqs.length })
}

main()
  .catch(err => {
    console.error(err)
    process.exit(1)
  })
  .finally(() => db.$disconnect())
