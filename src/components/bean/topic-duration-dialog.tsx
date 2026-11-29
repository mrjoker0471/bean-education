'use client'

// EXAM-LOCK-1 — duration-selection step for topic-practice tests.
// A student must choose one of the validated custom practice durations before
// a topic test begins. The choice is sent to /api/tests/start, which is the
// only authority: arbitrary client values are rejected server-side.
// This dialog is used by the exam workspace flows (topic picker chips and
// syllabus-tree topic buttons). The topic workspace uses an inline step.

import { useState } from 'react'
import { Loader2, Timer } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { TOPIC_PRACTICE_DURATIONS_MIN, TOPIC_TIMING_NOTE } from '@/lib/exam-lock'
import { cn } from '@/lib/utils'

export function TopicDurationDialog({
  topicName,
  open,
  pending,
  error,
  questionCount,
  onOpenChange,
  onConfirm,
}: {
  topicName: string
  open: boolean
  pending: boolean
  error: string | null
  questionCount: number
  onOpenChange: (open: boolean) => void
  onConfirm: (durationMin: number) => void
}) {
  const [durationMin, setDurationMin] = useState<number | null>(null)

  // Every opening starts a fresh decision — no pre-selected duration leaks in.
  // Guarded render-time adjustment (the pattern documented at
  // react.dev/learn/you-might-not-need-an-effect and used in exam-view).
  const [lastOpen, setLastOpen] = useState(open)
  if (open !== lastOpen) {
    setLastOpen(open)
    if (open) setDurationMin(null)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        role="dialog"
        aria-label="Choose topic practice duration"
        className="border-border bg-card sm:max-w-md"
      >
        <DialogHeader>
          <DialogTitle className="font-display text-foreground">Choose your practice duration</DialogTitle>
          <DialogDescription>
            Topic practice on <span className="font-medium text-foreground">{topicName}</span> —{' '}
            {questionCount} questions. {TOPIC_TIMING_NOTE}
          </DialogDescription>
        </DialogHeader>

        <div role="radiogroup" aria-label="Practice duration" className="mt-1 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {TOPIC_PRACTICE_DURATIONS_MIN.map(d => {
            const selected = durationMin === d
            return (
              <label
                key={d}
                className={cn(
                  'flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 text-sm font-medium transition-colors',
                  selected
                    ? 'border-gold bg-gold/10 text-foreground'
                    : 'border-border bg-elevated text-muted-foreground hover:border-gold/40 hover:text-foreground',
                  pending && 'pointer-events-none opacity-60',
                )}
              >
                <input
                  type="radio"
                  name="topic-practice-duration-dialog"
                  className="sr-only"
                  checked={selected}
                  onChange={() => setDurationMin(d)}
                  disabled={pending}
                />
                <Timer className="h-3.5 w-3.5 text-gold" aria-hidden />
                {d} min
              </label>
            )
          })}
        </div>

        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
          The topic name stays hidden during the test and reappears with your results, explanations and revision
          plan.
        </p>

        {error && (
          <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {error}
          </p>
        )}

        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" className="border-border" disabled={pending} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            className="bg-gold text-primary-foreground hover:bg-gold-hover"
            disabled={durationMin === null || pending}
            onClick={() => { if (durationMin !== null) onConfirm(durationMin) }}
          >
            {pending
              ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> Preparing your test…</>
              : <>Start locked topic test</>}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
