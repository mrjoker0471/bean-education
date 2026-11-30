// ─── ACADEMIC-CATALOG-1 — server-side helpers for the academic routes ────────
// Resolves the viewer's authorization context (session identity + ACTIVE
// organization memberships) once per request so the pure guards in
// academic.ts can be applied against real data. Institution powers stay
// org-scoped: an org admin is NOT a global curator.

import { db } from '@/lib/db'
import { getSessionStudent } from '@/lib/auth'
import type { AcademicViewerShape } from '@/lib/academic'

export interface AcademicViewer extends AcademicViewerShape {
  studentId: string | null
  role: string | null
  activeOrgIds: string[]
}

/** Guest viewer — public published courses only. */
export function guestAcademicViewer(): AcademicViewer {
  return { studentId: null, role: null, activeOrgIds: [] }
}

/** Resolve the signed-in viewer's full academic authorization context. */
export async function resolveAcademicViewer(): Promise<AcademicViewer> {
  const student = await getSessionStudent()
  if (!student) return guestAcademicViewer()
  const memberships = await db.organizationMembership.findMany({
    where: { studentId: student.id, status: 'ACTIVE' },
    select: { organizationId: true },
  })
  return {
    studentId: student.id,
    role: student.role,
    activeOrgIds: memberships.map(m => m.organizationId),
  }
}

/** Append-only management audit — never throws (audit is best-effort by design). */
export async function recordAcademicAudit(
  courseId: string,
  actorId: string,
  actorRole: string,
  action: string,
  detail?: Record<string, unknown>,
): Promise<void> {
  try {
    await db.academicAuditEvent.create({
      data: {
        courseId,
        actorId,
        actorRole,
        action,
        detailJson: detail ? JSON.stringify(detail) : null,
      },
    })
  } catch (err) {
    console.error('[academic-audit] non-fatal write failure', err)
  }
}
