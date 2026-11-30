'use client'

// ─── PRODUCT-CONSOLIDATION-1 (F13): one authoritative material edit dialog ────
// The workspace "Organise" dialog (title + subject + topic labels) and the
// materials "Rename" dialog (title only) were two hand-rolled implementations
// of the SAME workflow — both patch the material via `api.renameMaterial`
// (PATCH /api/materials/:id). This shared component is now the single edit
// surface; the two views keep their own trigger labels and modes:
//   • mode 'title' — the materials pipeline rename (title only)
//   • mode 'full'  — the workspace organise (title + subject + topic labels)
// Labels are always the user's own and never shown to anyone else.

import { useEffect, useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Loader2, PenLine } from 'lucide-react'
import { api } from '@/lib/api'
import { toast } from '@/hooks/use-toast'
import type { MaterialListItemDTO } from '@/lib/types'

export function MaterialEditDialog({
  doc,
  guestId,
  open,
  onOpenChange,
  onSaved,
  mode = 'title',
}: {
  doc: MaterialListItemDTO
  guestId: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onSaved: () => void
  mode?: 'title' | 'full'
}) {
  const [title, setTitle] = useState(doc.title)
  const [subject, setSubject] = useState(doc.subjectLabel ?? '')
  const [topic, setTopic] = useState(doc.topicLabel ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Re-seed the fields each time a document is opened — never carry values
  // from one document into the next dialog instance.
  useEffect(() => {
    if (open) {
      setTitle(doc.title)
      setSubject(doc.subjectLabel ?? '')
      setTopic(doc.topicLabel ?? '')
      setError(null)
    }
  }, [open, doc.id, doc.title, doc.subjectLabel, doc.topicLabel])

  const save = async () => {
    if (saving) return
    if (!title.trim()) {
      setError('A title is required — it is how you will recognise this material.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      await api.renameMaterial(doc.id, guestId, {
        title: title.trim(),
        ...(mode === 'full' ? { subjectLabel: subject.trim() || null, topicLabel: topic.trim() || null } : {}),
      })
      toast({
        title: mode === 'full' ? 'Saved' : 'Renamed',
        description: mode === 'full' ? 'Your labels were updated.' : `This material is now “${title.trim()}”.`,
      })
      onOpenChange(false)
      onSaved()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save — try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={o => { if (!saving) onOpenChange(o) }}>
      <DialogContent className="bg-card sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-display">
            <PenLine className="h-4 w-4 text-gold" aria-hidden />
            {mode === 'full' ? `Organise “${doc.title}”` : 'Rename material'}
          </DialogTitle>
          <DialogDescription>
            {mode === 'full'
              ? 'Labels group documents in your workspace — they are yours and never shown to anyone else.'
              : 'Give this document a name you will recognise in your library.'}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor={`material-title-${doc.id}`}>Title</Label>
            <Input
              id={`material-title-${doc.id}`}
              value={title}
              onChange={e => setTitle(e.target.value)}
              maxLength={200}
              onKeyDown={e => { if (e.key === 'Enter') void save() }}
            />
          </div>
          {mode === 'full' && (
            <>
              <div className="space-y-1.5">
                <Label htmlFor={`material-subject-${doc.id}`}>Subject</Label>
                <Input
                  id={`material-subject-${doc.id}`}
                  value={subject}
                  onChange={e => setSubject(e.target.value)}
                  maxLength={120}
                  placeholder="e.g. Physics, Financial Accounting"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`material-topic-${doc.id}`}>Topic</Label>
                <Input
                  id={`material-topic-${doc.id}`}
                  value={topic}
                  onChange={e => setTopic(e.target.value)}
                  maxLength={120}
                  placeholder="e.g. Thermodynamics, Chapter 4"
                />
              </div>
            </>
          )}
          {error && <p className="text-xs text-destructive" role="alert">{error}</p>}
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            className="border-border text-muted-foreground hover:bg-elevated"
            onClick={() => onOpenChange(false)}
            disabled={saving}
          >
            Cancel
          </Button>
          <Button
            className="bg-gold text-primary-foreground hover:bg-gold-hover"
            onClick={() => void save()}
            disabled={saving || !title.trim()}
          >
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
