'use client'

// BEAN FUTUREPATH 1 — create-goal dialog.
//
// Everything collected here is the learner's OWN statement: the target, the
// motivation, the measurable-outcome description, an optional deadline, and an
// optional scope pin (exam or course) picked from the REAL catalogues. A goal
// without a scope pin is a fully supported stated-only goal (honest, unmapped).
// No suggestion, no inference, no auto-filling.

import { useEffect, useMemo, useState } from 'react'
import { useAppStore } from '@/lib/store'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '@/lib/api'

export interface CreateGoalPayload {
  title: string
  motivation: string | null
  outcomeNote: string | null
  targetDate: string | null
  domain: 'EXAM' | 'ACADEMIC' | null
  scopeKey: string | null
}

export function CreateGoalDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: (goalId: string) => Promise<void>
}) {
  const guestId = useAppStore(s => s.guestId)
  const [title, setTitle] = useState('')
  const [motivation, setMotivation] = useState('')
  const [outcome, setOutcome] = useState('')
  const [deadline, setDeadline] = useState('')
  const [mapScope, setMapScope] = useState(false)
  const [domain, setDomain] = useState<'EXAM' | 'ACADEMIC'>('EXAM')
  const [scopeKey, setScopeKey] = useState('')
  const [exams, setExams] = useState<Array<{ slug: string; name: string }>>([])
  const [courses, setCourses] = useState<Array<{ slug: string; title: string }>>([])
  const [loadingCatalogue, setLoadingCatalogue] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setNotice(null)
    if (!mapScope) return
    let cancelled = false
    setLoadingCatalogue(true)
    Promise.all([api.exams(), api.academicCourses()])
      .then(([examRes, courseRes]) => {
        if (cancelled) return
        setExams((examRes.exams ?? []).map(e => ({ slug: e.slug, name: e.name })))
        setCourses((courseRes.courses ?? []).map(c => ({ slug: c.slug, title: c.title })))
      })
      .catch(() => {
        if (!cancelled) setNotice('The catalogue lists could not be loaded. You can still create the goal without a scope.')
      })
      .finally(() => {
        if (!cancelled) setLoadingCatalogue(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, mapScope])

  const scopeOptions = useMemo(
    () => (domain === 'EXAM' ? exams.map(e => ({ slug: e.slug, label: e.name })) : courses.map(c => ({ slug: c.slug, label: c.title }))),
    [domain, exams, courses],
  )

  useEffect(() => {
    if (!open) {
      setTitle('')
      setMotivation('')
      setOutcome('')
      setDeadline('')
      setMapScope(false)
      setDomain('EXAM')
      setScopeKey('')
      setNotice(null)
    }
  }, [open])

  const valid = title.trim().length >= 3 && (!mapScope || scopeKey !== '')

  const submit = async () => {
    setBusy(true)
    setNotice(null)
    try {
      const res = await api.futurePathCreate(guestId, {
        title: title.trim(),
        motivation: motivation.trim() || null,
        outcomeNote: outcome.trim() || null,
        targetDate: deadline ? new Date(`${deadline}T12:00:00Z`).toISOString() : null,
        domain: mapScope ? domain : null,
        scopeKey: mapScope ? scopeKey : null,
      })
      await onCreated(res.goalId)
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'That did not work — please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto bg-card" data-testid="futurepath-create-dialog">
        <DialogHeader>
          <DialogTitle>State a goal</DialogTitle>
          <DialogDescription>Describe where you want to go, in your own words. BEAN stores exactly what you state — nothing is inferred.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 py-2">
          <div className="grid gap-2">
            <Label htmlFor="fp-create-title">Your target</Label>
            <Input
              id="fp-create-title"
              placeholder="e.g. Master Class 10 Science, or finish the Data Structures course"
              value={title}
              onChange={e => setTitle(e.target.value)}
              maxLength={140}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="fp-create-motivation">Why this goal matters to you (optional)</Label>
            <Textarea
              id="fp-create-motivation"
              placeholder="Your own reason — kept private to you."
              value={motivation}
              onChange={e => setMotivation(e.target.value)}
              maxLength={600}
              rows={2}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="fp-create-outcome">What done looks like (optional, measurable)</Label>
            <Textarea
              id="fp-create-outcome"
              placeholder="e.g. Strong mastery on every unit topic, verified by practice attempts"
              value={outcome}
              onChange={e => setOutcome(e.target.value)}
              maxLength={600}
              rows={2}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="fp-create-deadline">Deadline (optional — shown as days remaining only)</Label>
            <Input id="fp-create-deadline" type="date" value={deadline} onChange={e => setDeadline(e.target.value)} />
          </div>

          <div className="rounded-lg border border-border bg-background p-3">
            <label className="flex min-h-[44px] items-center gap-2 text-sm text-foreground">
              <input
                type="checkbox"
                checked={mapScope}
                onChange={e => setMapScope(e.target.checked)}
                className="h-4 w-4"
                aria-label="Map this goal to a curriculum scope"
                data-testid="futurepath-map-scope-checkbox"
              />
              Map this goal to a curriculum scope (enables requirements and trajectories)
            </label>
            {mapScope && (
              <div className="mt-3 grid gap-3">
                {loadingCatalogue ? (
                  <div role="status" aria-label="Loading catalogue">
                    <Skeleton className="h-8 w-full" />
                  </div>
                ) : (
                  <>
                    <div className="grid gap-2" role="group" aria-label="Curriculum domain">
                      <Label id="fp-domain-label">Curriculum domain</Label>
                      <div className="flex gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          aria-pressed={domain === 'EXAM'}
                          className="min-h-[44px] flex-1"
                          onClick={() => {
                            setDomain('EXAM')
                            setScopeKey('')
                          }}
                        >
                          Exam catalogue
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          aria-pressed={domain === 'ACADEMIC'}
                          className="min-h-[44px] flex-1"
                          onClick={() => {
                            setDomain('ACADEMIC')
                            setScopeKey('')
                          }}
                        >
                          Academic course
                        </Button>
                      </div>
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor="fp-create-scope">{domain === 'EXAM' ? 'Exam' : 'Course'}</Label>
                      <select
                        id="fp-create-scope"
                        value={scopeKey}
                        onChange={e => setScopeKey(e.target.value)}
                        className="min-h-[44px] rounded-md border border-input bg-background px-3 text-sm text-foreground"
                      >
                        <option value="">{scopeOptions.length === 0 ? 'Nothing available to you yet' : 'Choose…'}</option>
                        {scopeOptions.map(o => (
                          <option key={o.slug} value={o.slug}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                      {scopeOptions.length === 0 && (
                        <p className="text-xs text-muted-foreground">
                          {domain === 'EXAM' ? 'No exam catalogue has been published yet.' : 'No academic courses are visible to you yet.'}
                        </p>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
            {!mapScope && (
              <p className="mt-2 text-xs text-muted-foreground">
                Without a scope the goal stays exactly as you state it — lifecycle works fully, but no verified requirement mapping or trajectory is available (BEAN
                does not invent requirements).
              </p>
            )}
          </div>
        </div>
        {notice && (
          <p className="text-xs text-destructive" role="alert">
            {notice}
          </p>
        )}
        <DialogFooter>
          <Button variant="ghost" className="min-h-[44px]" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button className="min-h-[44px] bg-gold text-black hover:bg-gold/90" onClick={submit} disabled={busy || !valid} data-testid="futurepath-create-submit">
            Create goal
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
