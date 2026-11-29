/**
 * PhotoGallery — a folder of photographs shown as photographs.
 *
 * A gallery folder is not a filing cabinet: 77 identically-styled FileCards
 * hide the one thing the reader wants to see, which is the pictures. Tiles
 * carry the image itself, and clicking one opens a lightbox with keyboard
 * navigation and a download button.
 *
 * Selection is still offered to content managers so bulk delete keeps
 * working; the checkbox sits on the tile rather than in a table cell.
 */

'use client'

import { useCallback, useEffect, useState } from 'react'
import {
  downloadFile, downloadFileBlob, type StoredFile,
} from '@/lib/api'
import { Download, Loader2, X, ChevronLeft, ChevronRight, ImagePlus } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'

/** Absolute URL of the image bytes, for `<img src>`. */
function imageSrc(file: StoredFile): string {
  return file.storage === 'external' ? file.external_url : file.local_file
}

interface Props {
  files: StoredFile[]
  /** Show selection checkboxes for bulk actions. */
  selectable?: boolean
  selectedIds?: Set<number>
  onSelectChange?: (id: number, checked: boolean) => void
  /** Show a per-photo delete button when the caller allows it. */
  onDelete?: (id: number) => void
  /** Offer "Set as cover" for this photo; omitted when the caller may not. */
  onSetCover?: (id: number) => Promise<void> | void
  /** Id of the current cover, so the button can show its state. */
  coverId?: number | null
}

export function PhotoGallery({
  files,
  selectable = false,
  selectedIds,
  onSelectChange,
  onDelete,
  onSetCover,
  coverId = null,
}: Props) {
  // Index into `files` of the photo being viewed, or null when closed.
  const [openIndex, setOpenIndex] = useState<number | null>(null)
  const [downloading, setDownloading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const close = useCallback(() => setOpenIndex(null), [])
  const step = useCallback(
    (delta: number) => {
      setOpenIndex((current) => {
        if (current === null) return current
        return (current + delta + files.length) % files.length
      })
    },
    [files.length],
  )

  // Arrow keys walk the gallery, Escape closes it — the gestures a lightbox
  // is expected to answer to.
  useEffect(() => {
    if (openIndex === null) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
      else if (event.key === 'ArrowRight') step(1)
      else if (event.key === 'ArrowLeft') step(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [openIndex, close, step])

  if (files.length === 0) {
    return <p className="text-sm text-muted-foreground">No photos yet.</p>
  }

  const current = openIndex === null ? null : files[openIndex]

  const download = async (file: StoredFile) => {
    setDownloading(true)
    setError(null)
    try {
      if (file.storage === 'external') {
        const res = await downloadFile(file.id)
        if (res.url) window.open(res.url, '_blank')
        return
      }
      const blob = await downloadFileBlob(file.id)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = file.local_file.split('/').pop() || file.slug
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setDownloading(false)
    }
  }

  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {files.map((file, index) => {
          const selected = selectedIds?.has(file.id) ?? false
          return (
            <figure
              key={file.id}
              className={cn(
                'group relative overflow-hidden rounded-xl border bg-muted/30',
                selected && 'ring-2 ring-primary',
              )}
            >
              <button
                type="button"
                onClick={() => setOpenIndex(index)}
                className="block aspect-[4/3] w-full cursor-zoom-in"
                aria-label={`View ${file.title}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={imageSrc(file)}
                  alt={file.title}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                />
              </button>

              {selectable && (
                <input
                  type="checkbox"
                  checked={selected}
                  onChange={(e) => onSelectChange?.(file.id, e.target.checked)}
                  aria-label={`Select ${file.title}`}
                  className="absolute left-2 top-2 h-4 w-4 accent-primary"
                />
              )}

              <figcaption className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-linear-to-t from-black/70 to-transparent px-2 pb-1.5 pt-6 text-[11px] text-white">
                <span className="truncate">{file.title}</span>
              </figcaption>

              {onDelete && (
                <div className="absolute right-1.5 top-1.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                  <Button
                    variant="destructive"
                    size="icon"
                    className="h-6 w-6"
                    onClick={() => onDelete(file.id)}
                    aria-label={`Delete ${file.title}`}
                  >
                    <X size={12} />
                  </Button>
                </div>
              )}
            </figure>
          )
        })}
      </div>

      {error && (
        <p className="text-xs text-destructive">{error}</p>
      )}

      {current && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={current.title}
          className="fixed inset-0 z-50 flex flex-col bg-black/90"
          onClick={close}
        >
          <div className="flex items-center justify-between gap-3 p-3 text-white">
            <div className="min-w-0">
              <p className="truncate text-sm">
                {current.title}
                <span className="ml-2 text-white/50">
                  {(openIndex ?? 0) + 1} / {files.length}
                </span>
              </p>
              {current.caption && (
                <p className="truncate text-xs text-white/60">
                  {current.caption}
                </p>
              )}
            </div>
            <div className="flex items-center gap-1">
              {onSetCover && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-white hover:bg-white/10"
                  disabled={current.id === coverId}
                  onClick={(e) => {
                    e.stopPropagation()
                    void onSetCover(current.id)
                  }}
                >
                  <ImagePlus size={15} className="mr-1" />
                  {current.id === coverId ? 'Cover' : 'Set as cover'}
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                className="text-white hover:bg-white/10"
                disabled={downloading}
                onClick={(e) => {
                  e.stopPropagation()
                  void download(current)
                }}
              >
                {downloading ? (
                  <Loader2 size={15} className="mr-1 animate-spin" />
                ) : (
                  <Download size={15} className="mr-1" />
                )}
                Download
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="text-white hover:bg-white/10"
                onClick={close}
                aria-label="Close"
              >
                <X size={18} />
              </Button>
            </div>
          </div>

          <div className="relative flex flex-1 items-center justify-center overflow-hidden p-2">
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); step(-1) }}
              aria-label="Previous photo"
              className="absolute left-2 z-10 rounded-full bg-white/10 p-2 text-white hover:bg-white/20"
            >
              <ChevronLeft size={22} />
            </button>

            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={imageSrc(current)}
              alt={current.title}
              className="max-h-full max-w-full object-contain"
              onClick={(e) => e.stopPropagation()}
            />

            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); step(1) }}
              aria-label="Next photo"
              className="absolute right-2 z-10 rounded-full bg-white/10 p-2 text-white hover:bg-white/20"
            >
              <ChevronRight size={22} />
            </button>
          </div>
        </div>
      )}
    </>
  )
}
