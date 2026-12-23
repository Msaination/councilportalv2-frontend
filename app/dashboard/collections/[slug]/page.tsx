/**
 * Resource category detail — shows a single category's child sections + resources.
 * URL: /dashboard/collections/[slug]
 */

'use client'

import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import {
  fetchCategory, uploadFile, createCategory, deleteFile, deleteFiles, replaceFile,
  canManageContent, isAdmin, updateCategoryPresentation,
  type Category, type StoredFile,
} from '@/lib/api'
import { useAuth } from '@/components/auth-provider'
import { Breadcrumbs } from '@/components/breadcrumbs'
import { FileCard } from '@/components/file-card'
import { FileDropzone } from '@/components/file-dropzone'
import { PhotoGallery } from '@/components/photo-gallery'
import { FolderOpen, FolderPlus, Lock, Trash2 } from 'lucide-react'
import Link from 'next/link'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

export const dynamic = 'force-dynamic'

/**
 * A subfolder in the grid.
 *
 * Locked subfolders are shown rather than hidden: a folder reserved for
 * certain people should explain why it is out of reach instead of
 * vanishing. The reason is carried in `title` so it reaches hover, screen
 * readers and keyboard focus alike.
 */
function SubfolderTile({ category }: { category: Category }) {
  const locked = !category.can_view
  const cover = !locked && category.is_gallery ? category.cover_url : null
  const body = (
    <>
      {cover && (
        <div className="-mx-4 -mt-4 mb-3 overflow-hidden rounded-t-xl">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={cover}
            alt=""
            loading="lazy"
            className="h-24 w-full object-cover"
          />
        </div>
      )}
      <div className="flex items-center gap-2">
        <FolderOpen size={20} className="text-muted-foreground" />
        <span className="font-medium">{category.title}</span>
        {locked && (
          <Lock size={13} className="ml-auto shrink-0 text-red-500" />
        )}
      </div>
      <p className="text-xs text-muted-foreground mt-1">
        {locked
          ? 'Access restricted'
          : `${category.total_file_count} ${category.is_gallery ? 'photo' : 'file'}${category.total_file_count === 1 ? '' : 's'}`}
      </p>
    </>
  )

  if (locked) {
    return (
      <div
        aria-disabled="true"
        title="Access denied — this folder is restricted"
        className="cursor-not-allowed rounded-xl border border-red-200 bg-red-50/50 p-4 shadow-card transition-colors hover:border-red-300 hover:bg-red-50 dark:border-red-900/40 dark:bg-red-950/20 dark:hover:bg-red-950/30"
      >
        {body}
      </div>
    )
  }

  return (
    <Link
      href={`/dashboard/collections/${category.slug}`}
      className="block rounded-xl border border-green-200 bg-green-50/50 p-4 shadow-card transition-colors hover:border-green-300 hover:bg-green-50 dark:border-green-900/40 dark:bg-green-950/20 dark:hover:bg-green-950/30"
    >
      {body}
    </Link>
  )
}

export default function CollectionPage() {
  const params = useParams()
  const slug = params.slug as string
  const [category, setCategory] = useState<Category & { files: StoredFile[] } | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState({ done: 0, total: 0 })
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [showUpload, setShowUpload] = useState(false)
  const [showSubfolderForm, setShowSubfolderForm] = useState(false)
  const [subfolderTitle, setSubfolderTitle] = useState('')
  const [creatingSubfolder, setCreatingSubfolder] = useState(false)
  const [subfolderError, setSubfolderError] = useState<string | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set())
  const [deleting, setDeleting] = useState(false)
  const { user } = useAuth()
  const canManage = canManageContent(user)
  const admin = isAdmin(user)

  /** Upload every dropped/selected file, reporting per-file failures. */
  const handleFiles = async (picked: File[]) => {
    if (uploading || picked.length === 0) return
    setUploading(true)
    setActionError(null)
    setUploadProgress({ done: 0, total: picked.length })

    const uploaded: StoredFile[] = []
    const failed: string[] = []

    for (const [index, file] of picked.entries()) {
      try {
        // Assuming StoredFile.name should map to file.name, or use file.title if name is not available on StoredFile
        uploaded.push(
          await uploadFile({ file, category: category?.slug || undefined }),
        )
      } catch (err) {
        failed.push(`${file.name}: ${(err as Error).message}`)
      } finally {
        setUploadProgress({ done: index + 1, total: picked.length })
      }
    }

    if (uploaded.length > 0) {
      // Update category state with new files
      setCategory((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          files: [...uploaded, ...(prev.files || [])],
        };
      });
      setShowUpload(false)
    }
    if (failed.length > 0) {
      setActionError(
        `${failed.length} file(s) failed — ${failed.join('; ')}`,
      )
    }
    setUploading(false)
  }

  const handleCreateSubfolder = async () => {
    const title = subfolderTitle.trim()
    // Safely access category properties
    if (!title || !category || creatingSubfolder) return
    setCreatingSubfolder(true)
    setSubfolderError(null)
    try {
      const created = await createCategory({ title, parent: category.slug })
      setCategory((prev) =>
        prev ? { ...prev, children: [...(prev.children || []), created] } : prev)
      setSubfolderTitle('')
      setShowSubfolderForm(false)
    } catch (err) {
      setSubfolderError((err as Error).message)
    } finally {
      setCreatingSubfolder(false)
    }
  }

  const toggleSelected = (id: number, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (checked) next.add(id)
      else next.delete(id)
      return next
    })
  }

  const folderFiles = category?.files ?? []
  const allSelected = folderFiles.length > 0 &&
    folderFiles.every((file) => selectedIds.has(file.id))
  // The flag is the intent; the all-images fallback keeps folders from
  // before the flag existed rendering sensibly.
  const isGallery = Boolean(
    category?.is_gallery ||
    (folderFiles.length > 0 &&
      folderFiles.every((file) => file.preview_kind === 'image')),
  )

  const toggleSelectAll = (checked: boolean) => {
    setSelectedIds(
      checked ? new Set(folderFiles.map((file) => file.id)) : new Set(),
    )
  }

  /** Make a photo the folder's cover, then reflect the new URL locally. */
  const setCover = async (fileId: number) => {
    if (!canManage || !category) return
    setActionError(null)
    try {
      const updated = await updateCategoryPresentation(slug, {
        coverFileId: fileId,
      })
      setCategory((prev) =>
        prev ? { ...prev, cover_url: updated.cover_url } : prev)
    } catch (err) {
      setActionError((err as Error).message)
    }
  }

  /** Delete one or many files after confirmation, then drop them locally. */
  const removeFiles = async (ids: number[]) => {
    if (!canManage || deleting || ids.length === 0 || !category) return
    const label = ids.length === 1 ? 'this file' : `these ${ids.length} files`
    if (!window.confirm(`Delete ${label}? This cannot be undone.`)) return

    setDeleting(true)
    setActionError(null)
    try {
      if (ids.length === 1) {
        await deleteFile(ids[0])
      } else {
        await deleteFiles(ids)
      }
      setCategory((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          files: prev.files.filter((file) => !ids.includes(file.id)),
        };
      });
      setSelectedIds((prev) => {
        const next = new Set(prev)
        for (const id of ids) next.delete(id)
        return next
      })
    } catch (err) {
      setActionError((err as Error).message)
    } finally {
      setDeleting(false)
    }
  }

  /**
   * Swap a file's payload in place. The id, title, slug and every existing
   * link stay untouched — only the bytes (and derived size/type) change.
   */
  const replaceFilePayload = async (fileId: number, picked: File) => {
    if (!canManage || deleting) return
    setActionError(null)
    try {
      const updated = await replaceFile(fileId, picked)
      setCategory((prev) => {
        if (!prev) return null
        return {
          ...prev,
          files: prev.files.map((f) => (f.id === fileId ? updated : f)),
        }
      })
    } catch (err) {
      setActionError((err as Error).message)
    }
  }

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const data = await fetchCategory(slug)
        if (!cancelled) setCategory(data)
      } catch (e) {
        if (!cancelled) setError((e as Error).message)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [slug])

  if (loading) {
    return (
      <div className="p-6">
        <div className="animate-pulse space-y-4">
          <div className="h-7 bg-muted rounded w-48" />
          <div className="h-4 bg-muted rounded w-64" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {[...Array(4)].map((_, i) => (
              <Card key={i}>
                <CardContent className="p-4">
                  <div className="h-4 bg-muted rounded w-3/4" />
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="p-6">
        <div className="p-4 bg-destructive/10 text-destructive rounded-lg">
          {error}
        </div>
      </div>
    )
  }

  // Safely render if category is null
  if (!category) {
    return (
      <div className="p-6 text-center py-12">
        <FolderOpen size={48} className="mx-auto mb-2 text-muted-foreground" />
        <p>Folder not found.</p>
      </div>
    )
  }

  return (
    <div className="p-6 space-y-6">
      {/* Trail */}
      <Breadcrumbs category={category} />

      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{category.title}</h1>
          {category.description && (
            <p className="text-muted-foreground mt-1">{category.description}</p>
          )}
        </div>
        {canManage && (
          <div className="flex items-center gap-2 shrink-0">
            <Button
              size="sm"
              variant="outline"
              disabled={uploading || creatingSubfolder}
              onClick={() => {
                setShowSubfolderForm((open) => !open)
                setSubfolderError(null)
              }}
            >
              <FolderPlus size={16} className="mr-1" />
              New subfolder
            </Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={selectedIds.size === 0 || deleting || uploading}
              onClick={() => void removeFiles([...selectedIds])}
              aria-label={`Delete ${selectedIds.size} selected files`}
            >
              <Trash2 size={16} className="mr-1" />
              {deleting ? 'Deleting…' : `Delete (${selectedIds.size})`}
            </Button>
          </div>
        )}
      </div>

      {actionError && (
        <div className="p-3 bg-destructive/10 text-destructive text-sm rounded-lg">
          {actionError}
        </div>
      )}

      {canManage && (
        <div className="space-y-1">
          <FileDropzone
            onFiles={(files) => void handleFiles(files)}
            onRejected={setActionError}
            busy={uploading}
            hint={`Files are added to "${category.title}"`}
          />
          {uploading && uploadProgress.total > 0 && (
            <p className="text-xs text-muted-foreground">
              Uploading {uploadProgress.done}/{uploadProgress.total}…
            </p>
          )}
        </div>
      )}

      {canManage && showSubfolderForm && (
        <Card>
          <CardContent className="p-4 space-y-2">
            <Input
              placeholder="Subfolder name (e.g. 2026 Minutes)"
              value={subfolderTitle}
              onChange={(e) => setSubfolderTitle(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') void handleCreateSubfolder() }}
              autoFocus
            />
            <p className="text-xs text-muted-foreground">
              Created inside &ldquo;{category.title}&rdquo;.
            </p>
            {subfolderError && (
              <p className="text-sm text-destructive">{subfolderError}</p>
            )}
            <div className="flex gap-2">
              <Button
                size="sm"
                onClick={() => void handleCreateSubfolder()}
                disabled={creatingSubfolder || !subfolderTitle.trim()}
              >
                {creatingSubfolder ? 'Creating…' : 'Create subfolder'}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => { setShowSubfolderForm(false); setSubfolderError(null) }}
              >
                Cancel
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Subfolders */}
      {((category.children && category.children.length > 0) || showSubfolderForm) && (
        <section>
          <h2 className="text-lg font-semibold mb-3">Subfolders</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {(category.children ?? []).map((child) => (
              <SubfolderTile key={child.id} category={child} />
            ))}
          </div>
        </section>
      )}

      {/* Files */}
      <section>
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <h2 className="text-lg font-semibold">
            {isGallery ? 'Photos' : 'Files'} ({category.total_file_count || 0})
          </h2>
          {canManage && folderFiles.length > 0 && (
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <input
                type="checkbox"
                className="h-4 w-4 accent-primary"
                checked={allSelected}
                onChange={(e) => toggleSelectAll(e.target.checked)}
                aria-label="Select all files in this folder"
              />
              Select all
            </label>
          )}
        </div>
        {category.files && category.files.length > 0 ? (
          isGallery ? (
            <PhotoGallery
              files={category.files}
              selectable={canManage}
              selectedIds={selectedIds}
              onSelectChange={toggleSelected}
              onDelete={canManage ? (id) => void removeFiles([id]) : undefined}
              onSetCover={canManage ? setCover : undefined}
              coverId={category.cover_file_id}
            />
          ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {category.files.map((file) => (
            <FileCard
            key={file.id}
            file={file}
            selectable={canManage}
            selected={selectedIds.has(file.id)}
            onSelectChange={(checked) => toggleSelected(file.id, checked)}
            onDelete={canManage ? () => void removeFiles([file.id]) : undefined}
            onReplace={canManage ? (picked) => void replaceFilePayload(file.id, picked) : undefined}
            showCopyLink={admin}
            deleting={deleting}
          />
            ))}
          </div>
          )
        ) : (
          <p className="text-sm text-muted-foreground">No files in this folder.</p>
        )}
      </section>
    </div>
  )
}
