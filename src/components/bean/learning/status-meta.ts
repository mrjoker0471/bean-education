// Shared mastery-status presentation metadata for the learning surfaces.
// Single source of truth so the learning hub and the knowledge map render
// identical, readable status labels (text always, never colour alone).

import type { MasteryStatus } from '@/lib/learning/dto'

export const STATUS_META: Record<MasteryStatus, { label: string; className: string }> = {
  NOT_ASSESSED: { label: 'Not assessed', className: 'border-border text-muted-foreground bg-muted' },
  INSUFFICIENT_EVIDENCE: { label: 'Thin evidence', className: 'border-border text-muted-foreground bg-muted' },
  LEARNING: { label: 'Learning', className: 'border-destructive/40 text-destructive bg-destructive/10' },
  DEVELOPING: { label: 'Developing', className: 'border-gold/40 text-gold bg-gold/10' },
  STRONG: { label: 'Strong', className: 'border-success/40 text-success bg-success/10' },
  NEEDS_REVISION: { label: 'Needs revision', className: 'border-destructive bg-destructive/20 text-destructive' },
}

export const STATUS_LEGEND: Record<MasteryStatus, string> = {
  NOT_ASSESSED: 'No answered questions yet — nothing is claimed.',
  INSUFFICIENT_EVIDENCE: 'Fewer than 5 distinct questions answered — no band yet.',
  LEARNING: 'Below 60% over enough evidence.',
  DEVELOPING: '60-79% over enough evidence.',
  STRONG: '80%+ over enough evidence.',
  NEEDS_REVISION: 'A recent result dropped below 60% after being in a band.',
}
