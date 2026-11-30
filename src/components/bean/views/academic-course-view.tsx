'use client'

// ─── ACADEMIC-CATALOG-1 — course detail: course → semester → paper ───────────
// Learner path: pick a semester, pick a paper, practise. Papers show aggregate
// verified counts and honest practice eligibility (READY needs 4+ verified
// questions). Manage mode (owner | org admin | curator) can add semesters,
// papers and unit/topic structure; publication is curator-only and audited.

import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, BookOpenCheck, Clock, FileText, Layers, Lock, Plus, RefreshCcw } from 'lucide-react'
import { api } from '@/lib/api'
import { useAppStore } from '@/lib/store'
import type { AcademicCourseDetailDTO, AcademicPaperSummaryDTO } from '@/lib/types'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { EmptyState } from '@/components/bean/empty-state'
import { AcademicManageDialog } from '@/components/bean/academic-manage-dialog'

export function AcademicCourseView({ slug }: { slug: string }) {
  const navigate = useAppStore(s => s.navigate)
  const guestId = useAppStore(s => s.guestId)
  const [course, setCourse] = useState<AcademicCourseDetailDTO | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [manageOpen, setManageOpen] = useState(false)
  const [startingPaper, setStartingPaper] = useState<string | null>(null)
  const [startError, setStartError] = useState<string | null>(null)

  const load = useCallback((reset = false) => {
    if (reset) setError(null)
    api.academicCourse(slug)
      .then(res => setCourse(res.course))
      .catch(err => setError(err instanceof Error ? err.message : 'Failed to load the course'))
  }, [slug])

  useEffect(() => {
    let cancelled = false
    api.academicCourse(slug)
      .then(res => { if (!cancelled) setCourse(res.course) })
      .catch(err => { if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load the course') })
    return () => { cancelled = true }
  }, [slug])

  const startPaper = async (paper: AcademicPaperSummaryDTO) => {
    setStartingPaper(paper.id)
    setStartError(null)
    try {
      const res = await api.academicStart({ guestId, scope: 'PAPER', paperId: paper.id })
      navigate({ view: 'test', attemptId: res.attemptId })
    } catch (err) {
      setStartError(err instanceof Error ? err.message : 'Could not start the paper practice')
      setStartingPaper(null)
    }
  }

  if (error) {
    return (
      <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6">
        <EmptyState
          icon={Lock}
          title="Course not available"
          description={error}
          actionLabel="Back to Academic"
          onAction={() => navigate({ view: 'academic' })}
        />
      </main>
    )
  }

  if (!course) {
    return (
      <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6">
        <div className="animate-pulse space-y-4" aria-busy="true" aria-label="Loading course">
          <div className="h-8 w-1/2 rounded bg-muted" />
          <div className="h-24 rounded-xl bg-muted" />
        </div>
      </main>
    )
  }

  const hasPapers = course.semesters.some(sem => sem.papers.length > 0)

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6">
      <button
        type="button"
        onClick={() => navigate({ view: 'academic' })}
        className="mb-4 inline-flex items-center gap-2 text-sm text-muted-foreground transition hover:text-gold"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden /> All academic courses
      </button>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-foreground sm:text-3xl">{course.title}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {course.code && <Badge variant="outline" className="border-gold/40 text-gold">{course.code}</Badge>}
            {course.programme && <span>{course.programme}</span>}
            <Badge variant="outline" className={course.publicationStatus === 'PUBLISHED' ? 'border-emerald-500/40 text-emerald-500' : 'border-border text-muted-foreground'}>
              {course.publicationStatus === 'PUBLISHED' ? 'Published' : 'Draft'}
            </Badge>
            <span className="capitalize">{course.visibility.toLowerCase()} visibility</span>
          </div>
          {course.description && <p className="mt-3 max-w-2xl text-sm text-muted-foreground">{course.description}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {course.canManage && (
            <Button variant="outline" className="border-gold/40 text-gold hover:bg-gold/10" onClick={() => setManageOpen(true)}>
              <Plus className="mr-2 h-4 w-4" aria-hidden /> Manage structure
            </Button>
          )}
          {course.canManage && (
            <Button variant="ghost" size="icon" aria-label="Reload course" onClick={() => load(true)}>
              <RefreshCcw className="h-4 w-4" />
            </Button>
          )}
        </div>
      </div>

      {startError && (
        <Card className="mt-6 border-destructive/40">
          <CardContent className="p-4 text-sm text-destructive" role="alert">{startError}</CardContent>
        </Card>
      )}

      {!hasPapers && (
        <div className="mt-8">
          <EmptyState
            icon={Layers}
            title="No papers in this course yet"
            description="Semesters and papers appear here once the course structure is genuinely created. Practice opens as soon as a paper has enough verified questions."
          />
        </div>
      )}

      {course.semesters.map(sem => (
        <section key={sem.id} className="mt-8" aria-label={`Semester ${sem.semesterNumber}`}>
          <div className="flex items-center gap-3">
            <h2 className="font-display text-lg font-semibold text-foreground">
              Semester {sem.semesterNumber}
              {sem.label ? <span className="ml-2 text-sm font-normal text-muted-foreground">{sem.label}</span> : null}
            </h2>
            <div className="h-px flex-1 bg-border" aria-hidden />
          </div>
          {sem.papers.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">No papers created for this semester yet.</p>
          ) : (
            <ul className="mt-4 grid gap-4 lg:grid-cols-2">
              {sem.papers.map(paper => (
                <li key={paper.id}>
                  <Card className="h-full border-border bg-card">
                    <CardContent className="flex h-full flex-col p-5">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-display text-base font-semibold text-foreground">{paper.title}</h3>
                        {paper.practiceEligible ? (
                          <Badge variant="outline" className="shrink-0 border-emerald-500/40 text-emerald-500">Practice ready</Badge>
                        ) : (
                          <Badge variant="outline" className="shrink-0 border-border text-muted-foreground">Awaiting questions</Badge>
                        )}
                      </div>
                      {paper.paperCode && <p className="mt-1 text-xs text-muted-foreground">Paper code {paper.paperCode}</p>}
                      <dl className="mt-3 grid grid-cols-3 gap-2 text-xs text-muted-foreground">
                        <div className="flex items-center gap-1.5">
                          <Clock className="h-3.5 w-3.5 text-gold" aria-hidden />
                          <span>{paper.durationMin} min official</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <FileText className="h-3.5 w-3.5 text-gold" aria-hidden />
                          <span>{paper.totalQuestions} Q official</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <BookOpenCheck className="h-3.5 w-3.5 text-gold" aria-hidden />
                          <span>{paper.verifiedCount} verified{paper.negativeMark > 0 ? ` · −${paper.negativeMark} wrong` : ''}</span>
                        </div>
                      </dl>
                      <div className="mt-auto flex flex-wrap gap-2 pt-4">
                        <Button
                          size="sm"
                          className="bg-gold text-black hover:bg-gold/90"
                          disabled={!paper.practiceEligible || startingPaper === paper.id}
                          onClick={() => startPaper(paper)}
                        >
                          {startingPaper === paper.id ? 'Starting…' : 'Official paper practice'}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="border-gold/40 text-gold hover:bg-gold/10"
                          onClick={() => navigate({ view: 'academic-paper', paperId: paper.id, courseSlug: course.slug })}
                        >
                          Units &amp; topics
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}

      <AcademicManageDialog
        open={manageOpen}
        onOpenChange={setManageOpen}
        course={course}
        onDone={() => { setManageOpen(false); load(true) }}
      />
    </main>
  )
}
