'use client'

// ─── ACADEMIC-CATALOG-1 — paper detail: units → topics → practice ────────────
// Official paper practice uses the paper's own authoritative configuration;
// locked topic practice reuses the EXAM-LOCK-1 duration dialog (30/60/90/120)
// and the server masks the topic identity while the attempt is running.

import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, Clock, FileText, Lock } from 'lucide-react'
import { api } from '@/lib/api'
import { useAppStore } from '@/lib/store'
import type { AcademicCourseDetailDTO, AcademicPaperSummaryDTO } from '@/lib/types'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/bean/empty-state'
import { TopicDurationDialog } from '@/components/bean/topic-duration-dialog'

interface PaperContext {
  courseSlug: string
  courseTitle: string
  semesterNumber: number
  paper: AcademicPaperSummaryDTO
}

export function AcademicPaperView({ paperId, courseSlug }: { paperId: string; courseSlug?: string }) {
  const navigate = useAppStore(s => s.navigate)
  const guestId = useAppStore(s => s.guestId)
  const [context, setContext] = useState<PaperContext | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)
  const [startError, setStartError] = useState<string | null>(null)
  const [topicDialog, setTopicDialog] = useState<{ topicId: string; topicTitle: string; questionCount: number } | null>(null)
  const [durationError, setDurationError] = useState<string | null>(null)

  const loadFromCourse = useCallback(async (slug: string, cancelledRef: { value: boolean }) => {
    const detail = await api.academicCourse(slug)
    if (cancelledRef.value) return null
    for (const sem of detail.course.semesters) {
      const paper = sem.papers.find(p => p.id === paperId)
      if (paper) {
        return {
          courseSlug: detail.course.slug,
          courseTitle: detail.course.title,
          semesterNumber: sem.semesterNumber,
          paper,
        } satisfies PaperContext
      }
    }
    return null
  }, [paperId])

  useEffect(() => {
    const cancelledRef = { value: false }
    setError(null)
    const run = async () => {
      try {
        if (courseSlug) {
          const found = await loadFromCourse(courseSlug, cancelledRef)
          if (cancelledRef.value) return
          if (found) { setContext(found); return }
          setError('Paper not found in that course.')
          return
        }
        // Direct link without the course slug — resolve via the visible catalogue.
        const list = await api.academicCourses()
        for (const c of list.courses) {
          const found = await loadFromCourse(c.slug, cancelledRef)
          if (cancelledRef.value) return
          if (found) { setContext(found); return }
        }
        if (!cancelledRef.value) setError('Paper not found or not visible to you.')
      } catch (err) {
        if (!cancelledRef.value) setError(err instanceof Error ? err.message : 'Failed to load the paper.')
      }
    }
    run()
    return () => { cancelledRef.value = true }
  }, [courseSlug, loadFromCourse])

  const startPaper = async () => {
    if (!context) return
    setStarting(true)
    setStartError(null)
    try {
      const res = await api.academicStart({ guestId, scope: 'PAPER', paperId })
      navigate({ view: 'test', attemptId: res.attemptId })
    } catch (err) {
      setStartError(err instanceof Error ? err.message : 'Could not start the paper practice')
      setStarting(false)
    }
  }

  const confirmTopic = async (durationMin: number) => {
    if (!topicDialog) return
    setStarting(true)
    setDurationError(null)
    try {
      const res = await api.academicStart({
        guestId,
        scope: 'TOPIC',
        academicTopicId: topicDialog.topicId,
        durationMin,
      })
      setTopicDialog(null)
      navigate({ view: 'test', attemptId: res.attemptId })
    } catch (err) {
      setDurationError(err instanceof Error ? err.message : 'Could not start the topic practice')
    } finally {
      setStarting(false)
    }
  }

  if (error) {
    return (
      <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6">
        <EmptyState
          icon={Lock}
          title="Paper not available"
          description={error}
          actionLabel="Back to Academic"
          onAction={() => navigate({ view: 'academic' })}
        />
      </main>
    )
  }

  if (!context) {
    return (
      <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6">
        <div className="animate-pulse space-y-4" aria-busy="true" aria-label="Loading paper">
          <div className="h-8 w-1/2 rounded bg-muted" />
          <div className="h-24 rounded-xl bg-muted" />
        </div>
      </main>
    )
  }

  const p = context.paper

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6">
      <button
        type="button"
        onClick={() => navigate({ view: 'academic-course', slug: context.courseSlug })}
        className="mb-4 inline-flex items-center gap-2 text-sm text-muted-foreground transition hover:text-gold"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden /> {context.courseTitle}
      </button>

      <h1 className="font-display text-2xl font-semibold text-foreground sm:text-3xl">{p.title}</h1>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Badge variant="outline" className="border-gold/40 text-gold">Semester {context.semesterNumber}</Badge>
        {p.paperCode && <span>Paper code {p.paperCode}</span>}
        <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5 text-gold" aria-hidden /> {p.durationMin} minutes official</span>
        <span className="inline-flex items-center gap-1"><FileText className="h-3.5 w-3.5 text-gold" aria-hidden /> {p.totalQuestions} questions · +{p.marksPerQuestion} correct{p.negativeMark > 0 ? ` · −${p.negativeMark} wrong` : ''}</span>
        <Badge variant="outline" className={p.practiceEligible ? 'border-emerald-500/40 text-emerald-500' : 'border-border text-muted-foreground'}>
          {p.practiceEligible ? 'Practice ready' : `${p.verifiedCount} verified questions so far`}
        </Badge>
      </div>

      {startError && (
        <Card className="mt-6 border-destructive/40">
          <CardContent className="p-4 text-sm text-destructive" role="alert">{startError}</CardContent>
        </Card>
      )}

      <div className="mt-6">
        <Button
          className="bg-gold text-black hover:bg-gold/90"
          disabled={!p.practiceEligible || starting}
          onClick={startPaper}
        >
          {starting ? 'Starting…' : 'Start official paper practice'}
        </Button>
        <p className="mt-2 text-xs text-muted-foreground">
          Official timing comes from the paper itself: {p.durationMin} minutes, {p.totalQuestions} questions, +{p.marksPerQuestion} per correct{p.negativeMark > 0 ? `, −${p.negativeMark} per wrong` : ', no negative marking'}.
        </p>
      </div>

      <section className="mt-10" aria-label="Units and topics">
        <h2 className="font-display text-lg font-semibold text-foreground">Units &amp; topics</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Topic practice uses your own choice of timing (30/60/90/120 minutes) — it is explicitly not the official paper time.
        </p>
        {p.units.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              icon={FileText}
              title="No syllabus structure yet"
              description="Units and topics appear here once the paper's syllabus structure is created through the curation workflow. Topic practice opens when a topic has enough verified questions."
            />
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            {p.units.map(unit => (
              <Card key={unit.id} className="border-border bg-card">
                <CardContent className="p-5">
                  <h3 className="font-display text-base font-semibold text-foreground">{unit.title}</h3>
                  {unit.topics.length === 0 ? (
                    <p className="mt-2 text-sm text-muted-foreground">No topics defined for this unit yet.</p>
                  ) : (
                    <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                      {unit.topics.map(topic => (
                        <li key={topic.id}>
                          <div className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2.5">
                            <span className="min-w-0">
                              <span className="block truncate text-sm text-foreground">{topic.title}</span>
                              <span className="block text-xs text-muted-foreground">
                                {topic.verifiedCount >= 4
                                  ? 'Topic practice ready'
                                  : `${topic.verifiedCount} verified question${topic.verifiedCount === 1 ? '' : 's'} — needs 4`}
                              </span>
                            </span>
                            <Button
                              size="sm"
                              variant="outline"
                              className="shrink-0 border-gold/40 text-gold hover:bg-gold/10"
                              disabled={topic.verifiedCount < 4 || starting}
                              onClick={() => setTopicDialog({ topicId: topic.id, topicTitle: topic.title, questionCount: topic.verifiedCount })}
                            >
                              Practise
                            </Button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      <TopicDurationDialog
        topicName={topicDialog?.topicTitle ?? ''}
        questionCount={topicDialog?.questionCount ?? 0}
        open={topicDialog !== null}
        pending={starting}
        error={durationError}
        onOpenChange={open => { if (!open) { setTopicDialog(null); setDurationError(null) } }}
        onConfirm={confirmTopic}
      />
    </main>
  )
}
