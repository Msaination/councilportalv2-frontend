/**
 * FileCard — compact card preview for a single document.
 * Shows title, type icon, size, rating, and download button.
 */

'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import type { StoredFile } from '@/lib/api'
import { downloadFile, downloadFileBlob, fetchInlineFileBlob } from '@/lib/api'
import { formatFileSize } from '@/lib/file-types'
import { FileTypeBadge } from '@/components/file-type-badge'
import { Download, Star, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

interface Props {
  file: StoredFile
  /** Show a selection checkbox for bulk actions. */
  selectable?: boolean
  selected?: boolean
  onSelectChange?: (selected: boolean) => void
  /** Show a per-file delete button when the caller allows it. */
  onDelete?: () => void
  deleting?: boolean
  /** Extra content rendered inside the card body, above the download button. */
  extra?: React.ReactNode
}

export function FileCard({
  file, selectable = false, selected = false, onSelectChange,
  onDelete, deleting = false, extra,
}: Props) {
  const [downloading, setDownloading] = useState(false)

  const handleDownload = async () => {
    setDownloading(true)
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
      console.error('Download failed:', err)
    } finally {
      setDownloading(false)
    }
  }

  return (
    <Card className="group">
      <CardHeader>
        <div className="flex items-start gap-2">
          {selectable && (
            <input
              type="checkbox"
              checked={selected}
              onChange={(event) => onSelectChange?.(event.target.checked)}
              aria-label={`Select ${file.title}`}
              className="mt-1 h-4 w-4 accent-primary"
            />
          )}
          <CardTitle className="flex-1">
            <Link href={`/files/${file.id}`} className="hover:text-primary transition-colors">
              {file.title}
            </Link>
          </CardTitle>
          {onDelete && (
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-muted-foreground hover:text-destructive"
              onClick={onDelete}
              disabled={deleting}
              aria-label={`Delete ${file.title}`}
            >
              <Trash2 size={15} />
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent>
        <div className="flex items-center gap-2 text-xs text-muted-foreground mb-2">
          <FileTypeBadge extension={file.extension} showLabel size={13} />
          <span>•</span>
          <span>{formatFileSize(file.filesize)}</span>
          <span>•</span>
          <span className="truncate">{file.category?.title ?? 'Root Files'}</span>
        </div>

        {file.rating_count > 0 && (
          <div className="flex items-center gap-1 mb-3">
            <Star size={14} className="fill-yellow-400 text-yellow-400" />
            <span className="text-xs text-muted-foreground">
              {file.rating_avg?.toFixed(1)} ({file.rating_count})
            </span>
          </div>
        )}

        {extra}

        <Button
          variant="outline"
          size="sm"
          onClick={handleDownload}
          disabled={downloading || !file.can_download}
          className="w-full"
        >
          <Download size={14} />
          {downloading ? 'Downloading...' : 'Download'}
        </Button>
      </CardContent>
    </Card>
  )
}

// FileCard component

/** Fetches a private local image through the auth header and renders it at
 *  its natural size, so posters read as posters rather than a cropped tile. */
export function InlineImage({ file, className }: { file: StoredFile; className?: string }) {
  const external = file.storage === 'external' ? file.external_url : null
  const [blobUrl, setBlobUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (external) return
    let cancelled = false
    let objectUrl: string | null = null
    fetchInlineFileBlob(file.id)
      .then((blob) => {
        if (cancelled) return
        objectUrl = URL.createObjectURL(blob)
        setBlobUrl(objectUrl)
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [file.id, external])

  const src = external ?? blobUrl
  if (failed) return null
  if (!src) {
    return <div className="my-3 h-40 animate-pulse rounded-md bg-muted" />
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- blob/external URLs cannot use next/image
    <img
      src={src}
      alt={file.title}
      className={`w-full h-auto rounded-md border ${className}`}
      loading="lazy"
    />
  )
}

interface FileWithPreviewProps extends Props {
  /** Show image files in full inside the card (meeting posters). */
  showImagePreview?: boolean
}

export function FileWithPreview({
  showImagePreview = false, extra, ...props
}: FileWithPreviewProps) {
  const hasImage = props.file.preview_kind === 'image' &&
    Boolean(props.file.local_file || props.file.external_url)
  if (!showImagePreview || !hasImage) return <FileCard {...props} extra={extra} />
  return (
    <FileCard
      {...props}
      extra={(
        <>
          <InlineImage file={props.file} />
          {extra}
        </>
      )}
    />
  )
}
