// ─── Institution Intelligence 1: the institution-level aggregate read ────────
// GET returns the aggregate-only institution intelligence payload for one
// organization. Authorization is fail-closed and layered: a signed-in session
// with an ACTIVE membership holding OWNER/ADMIN/INSTRUCTOR, and an APPROVED,
// active organization (the service re-verifies all of it). The payload carries
// counts, distributions and label snapshots only — it structurally cannot
// carry a per-learner row (dto.ts is pinned by tests). Every read is recorded
// in the organization's append-only audit stream.

import { NextResponse, type NextRequest } from 'next/server'
import { requireStudent } from '@/lib/auth'
import { rateLimited } from '@/lib/rate-limit'
import { buildOrganizationIntelligence } from '@/lib/institution-intelligence/service'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type Params = { params: Promise<{ id: string }> }

export async function GET(_req: NextRequest, { params }: Params) {
  const { id } = await params
  const student = await requireStudent()
  if (!student) return NextResponse.json({ error: 'Sign in required' }, { status: 401 })
  if (!id || id.length > 64) return NextResponse.json({ error: 'Invalid organization id' }, { status: 400 })
  if (rateLimited(`org-intel:${student.id}`, 30, 60_000)) {
    return NextResponse.json({ error: 'Too many requests — slow down.' }, { status: 429 })
  }
  const result = await buildOrganizationIntelligence(id, student.id)
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
  return NextResponse.json(result.data, { headers: { 'Cache-Control': 'no-store' } })
}
