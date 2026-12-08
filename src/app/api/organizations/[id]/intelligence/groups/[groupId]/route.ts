// ─── Institution Intelligence 1: the cohort (OrganizationGroup) read ─────────
// GET returns the aggregate-only intelligence payload for ONE cohort of the
// organization. The service re-verifies that the group belongs to the
// organization — another institution's cohort is an honest 404. Topic detail
// is suppressed below the 3-member privacy floor (counts-only mode). Every
// read is recorded in the organization's append-only audit stream.

import { NextResponse, type NextRequest } from 'next/server'
import { requireStudent } from '@/lib/auth'
import { rateLimited } from '@/lib/rate-limit'
import { buildGroupIntelligence } from '@/lib/institution-intelligence/service'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type Params = { params: Promise<{ id: string; groupId: string }> }

export async function GET(_req: NextRequest, { params }: Params) {
  const { id, groupId } = await params
  const student = await requireStudent()
  if (!student) return NextResponse.json({ error: 'Sign in required' }, { status: 401 })
  if (!id || id.length > 64 || !groupId || groupId.length > 64) {
    return NextResponse.json({ error: 'Invalid identifier' }, { status: 400 })
  }
  if (rateLimited(`org-cohort-intel:${student.id}`, 30, 60_000)) {
    return NextResponse.json({ error: 'Too many requests — slow down.' }, { status: 429 })
  }
  const result = await buildGroupIntelligence(id, groupId, student.id)
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
  return NextResponse.json(result.data, { headers: { 'Cache-Control': 'no-store' } })
}
