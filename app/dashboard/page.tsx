/**
 * Dashboard home — overview stats + recent activity.
 */

'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  fetchDocumentHealth, type DocumentHealth,
} from '@/lib/api'
import { fetchRootCategories, checkJwtAuth, fetchMeetings, type Category, type Meeting } from '@/lib/api'
import { isoDay } from '@/lib/meetings'
import {
  ArrowRight,
  CalendarDays,
  Clock,
  Download,
  FileWarning,
  FolderOpen,
  Lock,
  MapPin,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import Link from 'next/link'

/** Human-readable storage size for the Document Management header. */
function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[unit]}`
}

const HEALTH_TONE = {
  amber: {
    icon: 'bg-amber-100 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400',
    value: 'text-amber-700 dark:text-amber-400',
  },
  slate: {
    icon: 'bg-muted text-muted-foreground',
    value: 'text-foreground',
  },
} as const

/** One health figure. These report gaps, so a zero is a good result — the
 *  card stays neutral rather than celebratory or alarming.
 *
 *  `value` may be null: a committee-scoped viewer is not shown portal-wide
 *  figures at all, which is a different statement from "zero". */
function HealthTile({
  label,
  value,
  hint,
  href,
  tone,
  icon,
}: {
  label: string
  value: number | null
  hint: string
  href?: string
  tone: keyof typeof HEALTH_TONE
  icon: React.ReactNode
}) {
  const toneClasses = HEALTH_TONE[tone]
  const body = (
    <CardContent className="p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">{label}</p>
          <p className={`text-3xl font-bold ${toneClasses.value}`}>
            {value === null ? '—' : value}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
        </div>
        <div className={`shrink-0 rounded-lg p-2 ${toneClasses.icon}`}>
          {icon}
        </div>
      </div>
    </CardContent>
  )

  if (!href || value === null) return <Card>{body}</Card>
  return (
    <Link href={href} className="block rounded-xl transition-shadow hover:shadow-md">
      <Card className="h-full">{body}</Card>
    </Link>
  )
}

/** A resource folder on the dashboard.
 *
 *  Locked folders are shown rather than hidden: a committee you are not a
 *  member of should explain itself, not vanish. The reason is carried in
 *  `title` so it is available on hover *and* to a screen reader, and not only
 *  to a sighted mouse user.
 */
function ResourceTile({ category }: { category: Category }) {
  const locked = !category.can_view
  // A gallery tile shows a photograph; a plain folder keeps its text header.
  const cover = !locked && category.is_gallery ? category.cover_url : null
  const body = (
    <>
      {cover && (
        <div className="-mx-4 -mt-4 mb-3 overflow-hidden rounded-t-lg">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={cover}
            alt=""
            loading="lazy"
            className="h-28 w-full object-cover"
          />
        </div>
      )}
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-medium">{category.title}</h3>
        {locked && (
          <Lock size={14} className="mt-0.5 shrink-0 text-red-500" />
        )}
      </div>
      <p className="text-xs text-muted-foreground mt-1">
        {category.total_file_count} {category.is_gallery ? 'photo' : 'file'}
        {category.total_file_count === 1 ? '' : 's'}
      </p>
      {locked && (
        <p className="text-[11px] text-red-600/80 mt-1">
          Access restricted
        </p>
      )}
    </>
  )

  if (locked) {
    return (
      <div
        aria-disabled="true"
        title="Access denied — you are not a member of this committee"
        className="cursor-not-allowed rounded-lg border border-red-200 bg-red-50/50 p-4 transition-colors hover:border-red-300 hover:bg-red-50 dark:border-red-900/40 dark:bg-red-950/20 dark:hover:bg-red-950/30"
      >
        {body}
      </div>
    )
  }

  return (
    <Link
      href={`/dashboard/collections/${category.slug}`}
      className="block rounded-lg border border-green-200 bg-green-50/50 p-4 transition-colors hover:border-green-300 hover:bg-green-50 dark:border-green-900/40 dark:bg-green-950/20 dark:hover:bg-green-950/30"
    >
      {body}
    </Link>
  )
}

/** "Today" / "Tomorrow" / "in 5 days" — helps users scan the list fast. */
function relativeDay(iso: string): string {
  const start = new Date(iso)
  start.setHours(0, 0, 0, 0)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const days = Math.round((start.getTime() - today.getTime()) / 86_400_000)

  if (days === 0) return 'Today'
  if (days === 1) return 'Tomorrow'
  if (days < 7) return `In ${days} days`
  return start.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
}

function monthLabel(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { month: 'short' }).toUpperCase()
}

function dayLabel(iso: string): string {
  return String(new Date(iso).getDate()).padStart(2, '0')
}

function timeRange(meeting: Meeting): string {
  const start = new Date(meeting.starts_at).toLocaleTimeString([], {
    hour: '2-digit', minute: '2-digit',
  })
  if (!meeting.ends_at) return start
  const end = new Date(meeting.ends_at).toLocaleTimeString([], {
    hour: '2-digit', minute: '2-digit',
  })
  return `${start} – ${end}`
}

export default function DashboardPage() {
  // `stats` (the old download/upload summary) was superseded by the
  // Document Management health report and is no longer fetched: its only
  // consumers — "Top File" and "Most Downloaded" — always rendered nothing
  // because DownloadLog has never been written.
  const [health, setHealth] = useState<DocumentHealth | null>(null)
  const [categories, setCategories] = useState<Category[]>([])
  const [meetings, setMeetings] = useState<Meeting[]>([])
  const [canViewHealth, setCanViewHealth] = useState(false)
  const router = useRouter()
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const load = async () => {
      try {
        const me = await checkJwtAuth()
        if (!me) {
          router.push('/login')
          return
        }
        // Health is open to staff (whole portal) and committee owners (their
        // own committees), so the gate is the capability, not is_staff.
        const showHealth = me.capabilities.view_document_health
        setCanViewHealth(showHealth)
        const [healthData, catData, meetingData] = await Promise.all([
          showHealth ? fetchDocumentHealth() : Promise.resolve(null),
          // Locked committees are requested too, so the grid can show them as
          // denied rather than omit them.
          fetchRootCategories({ includeLocked: true }),
          fetchMeetings('all'),
        ])
        setHealth(healthData)
        setCategories(catData)
        setMeetings(meetingData.slice(0, 3))
      } catch (e) {
        if ((e as Error).message.includes('Not authenticated')) {
          router.push('/login')
        } else {
          console.error('Failed to load dashboard data:', e)
        }
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [router])

  useEffect(() => {
    if (window.location.hash === '#resources') {
      const element = document.getElementById('resources')
      if (element) {
        element.scrollIntoView({ behavior: 'smooth' })
      }
    }
  }, [])

  if (loading) {
    return (
      <div className="p-6 space-y-6">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {[...Array(4)].map((_, i) => (
            <Card key={i}>
              <CardContent className="p-6">
                <div className="animate-pulse h-8 bg-muted rounded mb-2" />
                <div className="animate-pulse h-4 bg-muted rounded w-2/3" />
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="p-6 space-y-6">
      {/* Document Management health — ECoP's core function.
          Complaints are an integration and are deliberately absent here. */}
      {canViewHealth && health && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold">
                Document Management
                {health.scope === 'committee' && (
                  <Badge variant="secondary" className="ml-2 align-middle text-[10px]">
                    Your committees
                  </Badge>
                )}
              </h2>
              <p className="text-sm text-muted-foreground">
                {health.scope === 'committee'
                  ? 'What still needs attention in your committees’ records.'
                  : 'What still needs attention in the records.'}
              </p>
            </div>
            <p className="text-xs text-muted-foreground">
              {health.totals.documents} documents ·{' '}
              {health.totals.categories} folders ·{' '}
              {health.totals.meetings} meetings
              {health.totals.storage_bytes > 0 && (
                <> · {formatBytes(health.totals.storage_bytes)}</>
              )}
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <HealthTile
              label="Unfiled documents"
              value={health.health.unfiled_documents}
              hint={
                health.health.unfiled_documents === null
                  ? 'Not shown for a committee view'
                  : 'Not in any folder, so hard to browse'
              }
              href={health.health.unfiled_documents === null
                ? undefined
                : '/dashboard/assets'}
              tone="amber"
              icon={<FileWarning size={22} />}
            />
            <HealthTile
              label="Empty folders"
              value={health.health.empty_categories}
              hint={`of ${health.totals.categories} folders`}
              href="/dashboard/collections"
              tone="slate"
              icon={<FolderOpen size={22} />}
            />
            <HealthTile
              label="Meetings without records"
              value={health.health.meetings_without_records}
              hint="Past meetings with no documents attached"
              href="/dashboard/calendar"
              tone="amber"
              icon={<CalendarDays size={22} />}
            />
            <HealthTile
              label="Never downloaded"
              value={health.health.never_downloaded}
              hint={
                health.download_history_since
                  ? `Downloads recorded since ${new Date(
                      health.download_history_since,
                    ).toLocaleDateString()}`
                  : 'Download logging starts with the first download'
              }
              tone="slate"
              icon={<Download size={22} />}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {/* Coverage by committee */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">By committee</CardTitle>
              </CardHeader>
              <CardContent>
                {health.coverage.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No committees yet.
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {health.coverage.slice(0, 6).map((row) => (
                      <li
                        key={row.team_id}
                        className="flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="truncate">{row.team_name}</span>
                        <span className="tabular-nums text-muted-foreground">
                          {row.documents} docs · {row.meetings} meetings
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {health.unassigned && health.unassigned.documents > 0 && (
                  <p className="mt-2 pt-2 border-t text-xs text-muted-foreground">
                    {health.unassigned.documents} documents are not assigned to
                    any committee.
                  </p>
                )}
              </CardContent>
            </Card>

            {/* Recent activity */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Recent uploads</CardTitle>
              </CardHeader>
              <CardContent>
                {health.recent_uploads.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Nothing uploaded yet.
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {health.recent_uploads.map((upload) => (
                      <li
                        key={upload.id}
                        className="flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="truncate">{upload.file_title || '—'}</span>
                        <span className="shrink-0 text-muted-foreground">
                          {upload.username || 'system'} ·{' '}
                          {new Date(upload.uploaded_at).toLocaleDateString()}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* Upcoming meetings */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
          <CardTitle className="text-lg font-semibold flex items-center gap-2">
            <CalendarDays size={18} className="text-primary" />
            Upcoming meetings
          </CardTitle>
          <Link
            href="/dashboard/calendar"
            className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
          >
            View all <ArrowRight size={14} />
          </Link>
        </CardHeader>
        <CardContent>
          {meetings.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-8 text-center">
              <CalendarDays size={32} className="text-muted-foreground/60" />
              <p className="text-sm font-medium">No upcoming meetings</p>
              <p className="text-xs text-muted-foreground">
                Your calendar is clear for now.
              </p>
            </div>
          ) : (
            <ul className="divide-y">
              {meetings.map((meeting, index) => {
                const isNext = index === 0
                return (
                  <li key={meeting.id}>
                    <Link
                      href={`/dashboard/calendar/${isoDay(new Date(meeting.starts_at))}#meeting-${meeting.id}`}
                      className="group flex items-start gap-3 py-3 first:pt-0 last:pb-0 rounded-md transition-colors hover:bg-accent/60"
                    >
                      {/* Date chip */}
                      <div
                        className={cn(
                          'flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-lg border text-center leading-none',
                          isNext
                            ? 'border-primary/30 bg-primary/10 text-primary'
                            : 'border-border bg-muted/50 text-muted-foreground',
                        )}
                      >
                        <span className="text-[10px] font-semibold tracking-wide">
                          {monthLabel(meeting.starts_at)}
                        </span>
                        <span className="text-base font-bold">
                          {dayLabel(meeting.starts_at)}
                        </span>
                      </div>

                      {/* Details */}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="truncate text-sm font-medium group-hover:underline">
                            {meeting.title}
                          </p>
                          {isNext && (
                            <Badge variant="secondary" className="shrink-0 text-[10px]">
                              Next
                            </Badge>
                          )}
                          {meeting.is_mine && (
                            <Badge variant="outline" className="shrink-0 text-[10px]">
                              Mine
                            </Badge>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                          <span className="flex items-center gap-1">
                            <Clock size={12} /> {timeRange(meeting)}
                          </span>
                          {meeting.location && (
                            <span className="flex items-center gap-1 truncate">
                              <MapPin size={12} /> {meeting.location}
                            </span>
                          )}
                          <span className="text-primary/80">{relativeDay(meeting.starts_at)}</span>
                        </div>
                      </div>
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </CardContent>
      </Card>
      
      {/* Resources — every committee is listed so the ones you cannot open
          explain themselves instead of quietly disappearing. */}
      <Card id="resources">
        <CardHeader>
          <CardTitle className="text-lg font-semibold">Resources</CardTitle>
        </CardHeader>
        <CardContent>
          {categories.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No resource folders yet.
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {categories.map((cat) => (
                <ResourceTile key={cat.id} category={cat} />
              ))}
            </div>
          )}
        </CardContent>
      </Card>

    </div>
  )
}
