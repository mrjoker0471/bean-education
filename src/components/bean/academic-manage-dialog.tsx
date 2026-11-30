'use client'

// ─── ACADEMIC-CATALOG-1 — course structure management dialog ─────────────────
// Owner | org admin | curator surface for building semesters, papers and
// unit/topic structure. Every action is server-enforced (canManageCourse) and
// audited; publication is NOT here — it is curator-only and handled through
// the dedicated publication action in the studio/workspace.

import { useState } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api } from '@/lib/api'
import type { AcademicCourseDetailDTO } from '@/lib/types'

type Mode = 'semester' | 'paper' | 'structure'

export function AcademicManageDialog({
  open,
  onOpenChange,
  course,
  onDone,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  course: AcademicCourseDetailDTO
  onDone: () => void
}) {
  const [mode, setMode] = useState<Mode>('semester')
  const [semesterNumber, setSemesterNumber] = useState('1')
  const [semesterLabel, setSemesterLabel] = useState('')
  const [semesterId, setSemesterId] = useState('')
  const [paperTitle, setPaperTitle] = useState('')
  const [paperCode, setPaperCode] = useState('')
  const [durationMin, setDurationMin] = useState('90')
  const [totalQuestions, setTotalQuestions] = useState('50')
  const [marks, setMarks] = useState('1')
  const [negative, setNegative] = useState('0')
  const [paperId, setPaperId] = useState('')
  const [unitsText, setUnitsText] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const semesterOptions = course.semesters

  const submit = async () => {
    setPending(true)
    setError(null)
    setNotice(null)
    try {
      if (mode === 'semester') {
        await api.academicCreateSemester({ courseId: course.id, semesterNumber: Number(semesterNumber), label: semesterLabel.trim() || undefined })
        setNotice(`Semester ${semesterNumber} created.`)
      } else if (mode === 'paper') {
        const res = await api.academicCreatePaper({
          semesterId,
          title: paperTitle.trim(),
          paperCode: paperCode.trim() || undefined,
          durationMin: Number(durationMin),
          totalQuestions: Number(totalQuestions),
          marksPerQuestion: Number(marks) || 1,
          negativeMark: Number(negative) || 0,
        })
        setNotice(`Paper "${res.paper.title}" created with its official configuration.`)
        setPaperId(res.paper.id)
        setMode('structure')
        onDoneRef.current = onDone
      } else {
        // One unit per line "Unit title | Topic A; Topic B"
        const units = unitsText
          .split('\n')
          .map(line => line.trim())
          .filter(Boolean)
          .map(line => {
            const [unitTitle, topicsPart] = line.split('|')
            return {
              title: (unitTitle ?? '').trim(),
              topics: (topicsPart ?? '')
                .split(';')
                .map(t => t.trim())
                .filter(Boolean)
                .map(title => ({ title })),
            }
          })
          .filter(u => u.title.length >= 2)
        if (units.length === 0) throw new Error('Add at least one unit line — "Unit title | Topic A; Topic B".')
        await api.academicCreateStructure({ paperId, units })
        setNotice('Unit/topic structure created.')
        setUnitsText('')
        if (onDoneRef.current) onDoneRef.current()
      }
      if (mode !== 'structure' || notice === 'Unit/topic structure created.') onDoneRef.current?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The action failed')
    } finally {
      setPending(false)
    }
  }

  // Keep the latest onDone without re-creating submit identity per render.
  const onDoneRef = { current: onDone }

  return (
    <Dialog open={open} onOpenChange={o => { onOpenChange(o); if (!o) onDone() }}>
      <DialogContent className="max-w-lg border-border bg-card">
        <DialogHeader>
          <DialogTitle className="font-display text-foreground">Manage course structure</DialogTitle>
          <DialogDescription className="text-muted-foreground">
            Build the catalogue honestly: semesters, papers with their official configuration, then unit/topic structure.
          </DialogDescription>
        </DialogHeader>

        <div role="tablist" aria-label="Structure step" className="flex gap-2">
          {(['semester', 'paper', 'structure'] as Mode[]).map(m => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => setMode(m)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium capitalize transition ${mode === m ? 'bg-gold/15 text-gold' : 'text-muted-foreground hover:text-foreground'}`}
            >
              {m}
            </button>
          ))}
        </div>

        <div className="grid gap-4">
          {mode === 'semester' && (
            <>
              <div className="grid gap-2">
                <Label htmlFor="mgt-sem-num">Semester number (1–12)</Label>
                <Input id="mgt-sem-num" type="number" min={1} max={12} value={semesterNumber} onChange={e => setSemesterNumber(e.target.value)} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="mgt-sem-label">Label (optional)</Label>
                <Input id="mgt-sem-label" value={semesterLabel} onChange={e => setSemesterLabel(e.target.value)} placeholder="e.g. Odd semester 2025" maxLength={200} />
              </div>
            </>
          )}

          {mode === 'paper' && (
            <>
              <div className="grid gap-2">
                <Label htmlFor="mgt-paper-sem">Semester</Label>
                <select
                  id="mgt-paper-sem"
                  aria-label="Semester"
                  className="h-10 rounded-md border border-border bg-background px-3 text-sm"
                  value={semesterId}
                  onChange={e => setSemesterId(e.target.value)}
                >
                  <option value="">Select a semester…</option>
                  {semesterOptions.map(s => (
                    <option key={s.id} value={s.id}>Semester {s.semesterNumber}</option>
                  ))}
                </select>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="mgt-paper-title">Paper title</Label>
                <Input id="mgt-paper-title" value={paperTitle} onChange={e => setPaperTitle(e.target.value)} placeholder="e.g. Design & Analysis of Algorithms" maxLength={200} />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="grid gap-2">
                  <Label htmlFor="mgt-paper-code">Paper code (optional)</Label>
                  <Input id="mgt-paper-code" value={paperCode} onChange={e => setPaperCode(e.target.value)} maxLength={60} />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="mgt-paper-duration">Official duration (minutes)</Label>
                  <Input id="mgt-paper-duration" type="number" min={5} max={300} value={durationMin} onChange={e => setDurationMin(e.target.value)} />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="mgt-paper-questions">Official question count</Label>
                  <Input id="mgt-paper-questions" type="number" min={1} max={500} value={totalQuestions} onChange={e => setTotalQuestions(e.target.value)} />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="mgt-paper-marks">Marks per question</Label>
                  <Input id="mgt-paper-marks" type="number" min={0} max={100} step="0.25" value={marks} onChange={e => setMarks(e.target.value)} />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="mgt-paper-negative">Negative mark per wrong answer</Label>
                  <Input id="mgt-paper-negative" type="number" min={0} max={100} step="0.25" value={negative} onChange={e => setNegative(e.target.value)} />
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                These values are the paper&apos;s authoritative configuration — practice always uses them.
              </p>
            </>
          )}

          {mode === 'structure' && (
            <>
              <div className="grid gap-2">
                <Label htmlFor="mgt-struct-paper">Paper ID (from the previous step)</Label>
                <Input id="mgt-struct-paper" value={paperId} onChange={e => setPaperId(e.target.value)} placeholder="AcademicPaper id" maxLength={64} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="mgt-struct-units">Units — one per line: &quot;Unit title | Topic A; Topic B&quot;</Label>
                <textarea
                  id="mgt-struct-units"
                  aria-label="Units and topics"
                  rows={6}
                  value={unitsText}
                  onChange={e => setUnitsText(e.target.value)}
                  className="rounded-md border border-border bg-background p-3 text-sm"
                  placeholder={'Unit 1 — Complexity Basics | Asymptotic notation; Recurrences\nUnit 2 — Sorting | Comparison sorts; Linear sorts'}
                />
              </div>
            </>
          )}

          {notice && <p className="text-sm text-emerald-500" role="status">{notice}</p>}
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>Close</Button>
          <Button
            className="bg-gold text-black hover:bg-gold/90"
            onClick={submit}
            disabled={
              pending ||
              (mode === 'semester' && !(Number(semesterNumber) >= 1 && Number(semesterNumber) <= 12)) ||
              (mode === 'paper' && (!semesterId || paperTitle.trim().length < 3)) ||
              (mode === 'structure' && !paperId)
            }
          >
            {pending ? 'Working…' : mode === 'structure' ? 'Create structure' : 'Create'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
