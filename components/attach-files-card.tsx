/**
 * Attach files to a meeting — search the files the caller may open,
 * tick agendas and annexures, save. Staff stage the Special Meeting
 * pack here instead of leaving for Django admin.
 */

'use client'

import { useEffect, useState } from 'react'
import {
  searchFiles, updateMeeting, type Meeting, type StoredFile,
} from '@/lib/api'
import { FileWithPreview } from '@/components/file-card'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { FileText, Trash2, X } from 'lucide-react'

interface AttachFilesCardProps {
  meeting: Meeting
  onSaved: (meeting: Meeting) => void
  onClose: () => void
}

export default function AttachFilesCard({
  meeting, onSaved, onClose,
}: AttachFilesCardProps) {
  const attached = new Set((meeting.attachments ?? []).map((a) => a.id))
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<StoredFile[]>([])
  const [selected, setSelected] = useState<number[]>([...attached])
  const [searching, setSearching] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    searchFiles(query)
      .then((files) => {
        if (!cancelled) setResults(files.slice(0, 30))
      })
      .catch((e) => {
        if (!cancelled) setError((e as Error).message)
      })
      .finally(() => {
        if (!cancelled) setSearching(false)
      })
    return () => { cancelled = true }
  }, [query])

  function toggle(id: number): void {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((kept) => kept !== id) : [...prev, id],
    )
  }

  const attachedFiles = (meeting.attachments ?? []).filter(
    (file) => selected.includes(file.id),
  )

  async function remove(id: number): Promise<void> {
    const next = selected.filter((kept) => kept !== id)
    setSaving(true)
    setError(null)
    try {
      const updated = await updateMeeting(meeting.id, { file_ids: next })
      setSelected(next)
      onSaved(updated)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  async function save(): Promise<void> {
    setSaving(true)
    setError(null)
    try {
      const updated = await updateMeeting(meeting.id, { file_ids: selected })
      onSaved(updated)
      onClose()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
        <CardTitle className="text-base">Attach files</CardTitle>
        <Button size="sm" variant="ghost" className="h-8 w-8 p-0" onClick={onClose}>
          <X size={14} />
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        <Input
          placeholder="Search agendas, annexures…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {attachedFiles.length > 0 && (
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">
              Currently attached ({attachedFiles.length}) — images show a
              preview so a wrong attachment is easy to spot.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              {attachedFiles.map((file) => (
                <FileWithPreview
                  key={file.id}
                  file={file}
                  showImagePreview
                  extra={
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full mb-2 text-destructive hover:text-destructive"
                      disabled={saving}
                      onClick={() => remove(file.id)}
                    >
                      <Trash2 size={14} /> Remove from meeting
                    </Button>
                  }
                />
              ))}
            </div>
          </div>
        )}
        {selected.length > 0 && (
          <p className="text-sm text-muted-foreground">
            {selected.length} file{selected.length === 1 ? '' : 's'} selected
          </p>
        )}
        {searching && (
          <p className="text-sm text-muted-foreground">Searching…</p>
        )}
        <div className="space-y-1.5 max-h-72 overflow-y-auto">
          {results.map((file) => {
            const checked = selected.includes(file.id)
            return (
              <label
                key={file.id}
                className="flex items-center gap-2 rounded border px-2 py-1.5 text-sm cursor-pointer hover:bg-muted"
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggle(file.id)}
                  className="h-4 w-4"
                />
                <FileText size={14} className="shrink-0 text-muted-foreground" />
                <span className="truncate flex-1">{file.title}</span>
                {attached.has(file.id) && (
                  <Badge variant="secondary" className="shrink-0">attached</Badge>
                )}
              </label>
            )
          })}
          {!searching && results.length === 0 && (
            <p className="text-sm text-muted-foreground">
              No files found. Upload them under Resources first.
            </p>
          )}
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex gap-2">
          <Button size="sm" onClick={save} disabled={saving}>
            {saving ? 'Saving…' : 'Save attachments'}
          </Button>
          <Button size="sm" variant="outline" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
