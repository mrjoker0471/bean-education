'use client'

// ─── ACADEMIC-CATALOG-1 — course creation dialog ─────────────────────────────
// PRIVATE courses for any signed-in student; ORG courses require that
// organization's admin; PUBLIC courses are curator-authorised (the server
// enforces all three — the dialog merely mirrors the rules for honest UX).

import { useMemo, useState } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { api } from '@/lib/api'
import { useAppStore } from '@/lib/store'

export function AcademicCreateCourseDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const navigate = useAppStore(s => s.navigate)
  const authedStudent = useAppStore(s => s.authedStudent)
  const isCurator = authedStudent?.role === 'PYQ_CURATOR' || authedStudent?.role === 'ADMIN'
  const [title, setTitle] = useState('')
  const [code, setCode] = useState('')
  const [programme, setProgramme] = useState('')
  const [description, setDescription] = useState('')
  const [visibility, setVisibility] = useState<'PRIVATE' | 'ORG' | 'PUBLIC'>('PRIVATE')
  const [organizationId, setOrganizationId] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const visibilityOptions = useMemo(() => {
    const opts: Array<{ value: 'PRIVATE' | 'ORG' | 'PUBLIC'; label: string; hint: string }> = [
      { value: 'PRIVATE', label: 'Private', hint: 'Only you can see and practise this course.' },
    ]
    if (authedStudent) opts.push({ value: 'ORG', label: 'My organization', hint: 'Members of an organization you administer.' })
    if (isCurator) opts.push({ value: 'PUBLIC', label: 'Public', hint: 'Listed for every learner once published by a curator.' })
    return opts
  }, [authedStudent, isCurator])

  const valid = title.trim().length >= 3 && (visibility !== 'ORG' || organizationId.trim().length > 0)

  const submit = async () => {
    setPending(true)
    setError(null)
    try {
      const res = await api.academicCreateCourse({
        title: title.trim(),
        code: code.trim() || undefined,
        programme: programme.trim() || undefined,
        description: description.trim() || undefined,
        visibility,
        organizationId: visibility === 'ORG' ? organizationId.trim() : null,
      })
      onOpenChange(false)
      setTitle(''); setCode(''); setProgramme(''); setDescription(''); setOrganizationId('')
      navigate({ view: 'academic-course', slug: res.course.slug })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create the course')
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg border-border bg-card">
        <DialogHeader>
          <DialogTitle className="font-display text-foreground">Create an academic course</DialogTitle>
          <DialogDescription className="text-muted-foreground">
            Courses start as DRAFT. Structure (semesters, papers, units, topics) can be added right after creation.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor="academic-course-title">Course title</Label>
            <Input id="academic-course-title" value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Data Structures & Algorithms" maxLength={200} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="academic-course-code">Course code (optional)</Label>
              <Input id="academic-course-code" value={code} onChange={e => setCode(e.target.value)} placeholder="e.g. CS204" maxLength={60} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="academic-course-programme">Programme (optional)</Label>
              <Input id="academic-course-programme" value={programme} onChange={e => setProgramme(e.target.value)} placeholder="e.g. B.Tech CSE" maxLength={200} />
            </div>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="academic-course-description">Description (optional)</Label>
            <Textarea id="academic-course-description" value={description} onChange={e => setDescription(e.target.value)} rows={3} maxLength={2000} />
          </div>
          <div className="grid gap-2">
            <Label>Visibility</Label>
            <div role="radiogroup" aria-label="Course visibility" className="grid gap-2">
              {visibilityOptions.map(opt => (
                <label
                  key={opt.value}
                  className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm transition ${visibility === opt.value ? 'border-gold/50 bg-gold/5' : 'border-border'}`}
                >
                  <input
                    type="radio"
                    name="academic-course-visibility"
                    className="mt-1 accent-[hsl(var(--gold))]"
                    value={opt.value}
                    checked={visibility === opt.value}
                    onChange={() => setVisibility(opt.value)}
                  />
                  <span>
                    <span className="font-medium text-foreground">{opt.label}</span>
                    <span className="block text-xs text-muted-foreground">{opt.hint}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>
          {visibility === 'ORG' && (
            <div className="grid gap-2">
              <Label htmlFor="academic-course-org">Organization ID</Label>
              <Input id="academic-course-org" value={organizationId} onChange={e => setOrganizationId(e.target.value)} placeholder="Organization you administer" maxLength={64} />
            </div>
          )}
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>Cancel</Button>
          <Button
            className="bg-gold text-black hover:bg-gold/90"
            onClick={submit}
            disabled={pending || !valid}
          >
            {pending ? 'Creating…' : 'Create course'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
