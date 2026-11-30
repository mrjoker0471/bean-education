'use client'

// ─── ACADEMIC-CATALOG-1 — academic course catalogue (learner entry) ──────────
// Course → semester → paper → unit → topic → practice. Honest empty state:
// the catalogue only ever shows real, curated courses — nothing is invented,
// and private courses stay private (server-enforced visibility).

import { useEffect, useState } from 'react'
import { GraduationCap, Layers, Plus } from 'lucide-react'
import { api } from '@/lib/api'
import { useAppStore } from '@/lib/store'
import type { AcademicCourseSummaryDTO } from '@/lib/types'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/bean/empty-state'
import { AcademicCreateCourseDialog } from '@/components/bean/academic-create-course-dialog'

export function AcademicView() {
  const navigate = useAppStore(s => s.navigate)
  const authedStudent = useAppStore(s => s.authedStudent)
  const [courses, setCourses] = useState<AcademicCourseSummaryDTO[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [createOpen, setCreateOpen] = useState(false)

  useEffect(() => {
    let cancelled = false
    api.academicCourses()
      .then(res => { if (!cancelled) setCourses(res.courses) })
      .catch(err => { if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load courses') })
    return () => { cancelled = true }
  }, [authedStudent?.id])

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-foreground sm:text-3xl">Academic Courses</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            University-style course catalogues — browse a course, pick a semester and paper, and
            practise official papers or individual topics. Published courses are curated; private
            courses stay private to their owners.
          </p>
        </div>
        {authedStudent && (
          <Button
            className="border-gold/40 bg-gold/10 text-gold hover:bg-gold/20"
            variant="outline"
            onClick={() => setCreateOpen(true)}
          >
            <Plus className="mr-2 h-4 w-4" aria-hidden /> New course
          </Button>
        )}
      </div>

      {error && (
        <Card className="mt-6 border-destructive/40">
          <CardContent className="p-4 text-sm text-destructive">{error}</CardContent>
        </Card>
      )}

      {courses === null && !error && (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true" aria-label="Loading courses">
          {[0, 1, 2].map(i => (
            <Card key={i} className="animate-pulse bg-card/60">
              <CardContent className="p-5">
                <div className="h-5 w-2/3 rounded bg-muted" />
                <div className="mt-3 h-4 w-1/3 rounded bg-muted" />
                <div className="mt-4 h-4 w-full rounded bg-muted" />
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {courses !== null && courses.length === 0 && (
        <div className="mt-8">
          <EmptyState
            icon={GraduationCap}
            title="No courses published yet"
            description="Academic courses appear here once institutions publish them through the curation workflow. No course is listed until its structure and verified questions are genuinely in place."
          />
        </div>
      )}

      {courses !== null && courses.length > 0 && (
        <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {courses.map(course => (
            <li key={course.id}>
              <Card
                role="button"
                tabIndex={0}
                aria-label={`Open course ${course.title}`}
                className="h-full cursor-pointer border-border bg-card transition hover:border-gold/50"
                onClick={() => navigate({ view: 'academic-course', slug: course.slug })}
                onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') navigate({ view: 'academic-course', slug: course.slug }) }}
              >
                <CardContent className="flex h-full flex-col p-5">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="font-display text-lg font-semibold text-foreground">{course.title}</h2>
                    <Badge variant="outline" className="shrink-0 border-gold/40 text-gold">
                      {course.publicationStatus === 'PUBLISHED' ? 'Published' : 'Draft'}
                    </Badge>
                  </div>
                  {course.code && <p className="mt-1 text-xs text-muted-foreground">Course code {course.code}</p>}
                  {course.programme && <p className="mt-1 text-xs text-muted-foreground">{course.programme}</p>}
                  {course.description && (
                    <p className="mt-3 line-clamp-3 text-sm text-muted-foreground">{course.description}</p>
                  )}
                  <div className="mt-auto flex items-center gap-2 pt-4 text-xs text-muted-foreground">
                    <Layers className="h-3.5 w-3.5 text-gold" aria-hidden />
                    <span>
                      {course.semesterCount === 1 ? '1 semester' : `${course.semesterCount} semesters`}
                      {course.visibility !== 'PUBLIC' ? ` · ${course.visibility === 'ORG' ? 'Organization' : 'Private'}` : ''}
                    </span>
                  </div>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <AcademicCreateCourseDialog open={createOpen} onOpenChange={setCreateOpen} />
    </main>
  )
}
