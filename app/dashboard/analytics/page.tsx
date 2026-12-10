/**
 * Analytics — download/upload totals and recent activity.
 * Backed by the staff-only /api/admin/stats/ endpoints.
 *
 * URL: /dashboard/analytics
 */

'use client'

import { Fragment, useEffect, useMemo, useState } from 'react'
import {
  fetchStatsSummary, fetchDownloadLogs, fetchUploadLogs, fetchUserActivity,
  type ActivityEvent, type StatsSummary, type DownloadLog, type UploadLog,
  type UserActivity,
} from '@/lib/api'
import { useAuth } from '@/components/auth-provider'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import {
  ArrowDown, ArrowUp, BarChart3, ChevronDown, ChevronRight, ChevronsUpDown,
  Download, Upload, AlertTriangle, Search, X,
} from 'lucide-react'
import { formatDateTime } from '@/lib/utils'

type SortColumn = 'user' | 'lastLogin'
type SortDirection = 'asc' | 'desc'

interface HistorySort {
  column: SortColumn
  direction: SortDirection
}

/** Clicking a header cycles: ascending → descending → unsorted. */
function nextHistorySort(sort: HistorySort | null, column: SortColumn): HistorySort | null {
  if (!sort || sort.column !== column) return { column, direction: 'asc' }
  return sort.direction === 'asc' ? { column, direction: 'desc' } : null
}

function historySortLabel(sort: HistorySort | null, column: SortColumn): string {
  const name = column === 'user' ? 'username' : 'last login'
  if (!sort || sort.column !== column) return `Sort by ${name}`
  return `Sort by ${name}, ${sort.direction === 'asc' ? 'ascending' : 'descending'}`
}

const REPRESENTATION_LABELS: Record<UserActivity['representation'], string> = {
  ward: 'Ward councillor',
  pr: 'Proportional rep.',
  '': 'Not a councillor',
}

export default function AnalyticsPage() {
  const { user, loading: authLoading } = useAuth()
  const [summary, setSummary] = useState<StatsSummary | null>(null)
  const [downloads, setDownloads] = useState<DownloadLog[]>([])
  const [uploads, setUploads] = useState<UploadLog[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (authLoading || !user?.capabilities.view_platform_stats) return

    let cancelled = false
    Promise.all([
      fetchStatsSummary(),
      fetchDownloadLogs(),
      fetchUploadLogs(),
    ]).then(([summaryData, downloadData, uploadData]) => {
      if (cancelled) return
      setSummary(summaryData)
      setDownloads(downloadData)
      setUploads(uploadData)
    }).catch((e: unknown) => {
      if (!cancelled) setError((e as Error).message)
    }).finally(() => {
      if (!cancelled) setLoading(false)
    })

    return () => { cancelled = true }
  }, [authLoading, user?.capabilities.view_platform_stats])

  if (authLoading) {
    return <div className="p-6 text-sm text-muted-foreground">Loading…</div>
  }

  if (!user?.capabilities.view_platform_stats) {
    return (
      <div className="p-6">
        <Card>
          <CardContent className="p-6 flex items-start gap-3">
            <AlertTriangle size={20} className="text-muted-foreground shrink-0 mt-0.5" />
            <div>
              <p className="font-medium">Analytics is not available</p>
              <p className="text-sm text-muted-foreground mt-1">
                The module is switched off or your account has not been
                granted platform-analytics access. Ask the superadmin.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    )
  }

  if (loading) {
    return (
      <div className="p-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[...Array(3)].map((_, i) => (
          <Card key={i}>
            <CardContent className="p-6">
              <div className="animate-pulse h-6 bg-muted rounded w-32" />
            </CardContent>
          </Card>
        ))}
      </div>
    )
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center gap-2">
        <BarChart3 size={22} className="text-primary" />
        <h1 className="text-2xl font-bold">Analytics</h1>
      </div>

      {error && (
        <div className="p-4 bg-destructive/10 text-destructive rounded-lg flex items-start gap-2">
          <AlertTriangle size={18} className="mt-0.5 shrink-0" />
          <p className="text-sm">{error}</p>
        </div>
      )}

      {summary && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                <Download size={16} /> Total downloads
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-semibold">{summary.total_downloads}</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                <Upload size={16} /> Total uploads
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-semibold">{summary.total_uploads}</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Most downloaded
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-semibold">
                {summary.top_files[0]?.download_count ?? 0}
              </p>
              <p className="text-xs text-muted-foreground mt-1 truncate">
                {summary.top_files[0]?.title ?? 'No downloads yet'}
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {summary && summary.top_files.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Top files</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-border">
              {summary.top_files.map((file) => (
                <li key={file.id} className="flex items-center justify-between py-2 text-sm">
                  <span className="truncate pr-4">{file.title}</span>
                  <span className="text-muted-foreground tabular-nums">
                    {file.download_count}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <UserHistory />

      <ActivityTable
        title="Recent downloads"
        empty="No downloads recorded yet."
        rows={downloads.map((log) => ({
          id: `d-${log.id}`,
          name: log.file,
          who: log.user?.username ?? 'Anonymous',
          when: log.downloaded_at,
        }))}
      />

      <ActivityTable
        title="Recent uploads"
        empty="No uploads recorded yet."
        collapsible
        rows={uploads.map((log) => ({
          id: `u-${log.id}`,
          name: log.file,
          who: log.user?.username ?? 'Unknown',
          when: log.uploaded_at,
        }))}
      />
    </div>
  )
}

function formatTimestamp(value: string | null): string {
  return value ? formatDateTime(value) : '—'
}

function EventLabel({ event }: { event: ActivityEvent }) {
  return (
    <span className="inline-flex items-center gap-1">
      {event.type === 'download' ? <Download size={12} /> : <Upload size={12} />}
      {event.type}
    </span>
  )
}

/** Card whose header toggles the body, so long tables can be folded away. */
function CollapsibleCard({
  title, defaultOpen = false, headerExtra, children,
}: {
  title: React.ReactNode
  defaultOpen?: boolean
  headerExtra?: React.ReactNode
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <Card>
      <CardHeader>
        <button
          type="button"
          className="flex items-center gap-2 text-base font-semibold text-left w-full"
          aria-expanded={open}
          onClick={() => setOpen((prev) => !prev)}
        >
          {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
          {title}
          {headerExtra && (
            <span className="ml-auto text-sm font-normal text-muted-foreground">
              {headerExtra}
            </span>
          )}
        </button>
      </CardHeader>
      {open && children}
    </Card>
  )
}

/** Per-user history: summary row per user, expanding to their event feed. */
function UserHistory() {
  const [users, setUsers] = useState<UserActivity[]>([])
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [timeline, setTimeline] = useState<ActivityEvent[]>([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [sort, setSort] = useState<HistorySort | null>(null)

  useEffect(() => {
    let cancelled = false
    fetchUserActivity(selectedId ?? undefined)
      .then((report) => {
        if (cancelled) return
        setUsers(report.users)
        setTimeline(report.timeline)
        setError(null)
      })
      .catch((e: unknown) => {
        if (!cancelled) setError((e as Error).message)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [selectedId])

  const query = search.trim().toLowerCase()
  const visibleUsers = useMemo(() => {
    const filtered = query
      ? users.filter((u) => u.username.toLowerCase().includes(query))
      : users
    if (!sort) return filtered
    const direction = sort.direction === 'asc' ? 1 : -1
    return [...filtered].sort((a, b) => {
      if (sort.column === 'user') {
        return direction * a.username.localeCompare(b.username)
      }
      // Never-logged-in users always sort last, regardless of direction.
      if (!a.last_login || !b.last_login) {
        return a.last_login ? -1 : b.last_login ? 1 : 0
      }
      return direction *
        (new Date(a.last_login).getTime() - new Date(b.last_login).getTime())
    })
  }, [users, query, sort])

  const toggleSort = (column: SortColumn) =>
    setSort((prev) => nextHistorySort(prev, column))
  const sortIcon = (column: SortColumn) => {
    if (sort?.column !== column) return <ChevronsUpDown size={12} />
    return sort.direction === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />
  }

  return (
    <CollapsibleCard
      title="User login &amp; activity history"
      headerExtra={`${users.length} ${users.length === 1 ? 'user' : 'users'}`}
    >
      <CardHeader className="pt-0">
        {selectedId == null && (
          <div className="relative pt-2">
            <Search
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter users"
              aria-label="Filter users"
              className="pl-9"
            />
          </div>
        )}
        {selectedId != null && (
          <Button
            variant="outline"
            size="sm"
            className="self-start mt-2"
            onClick={() => setSelectedId(null)}
          >
            <X size={14} /> Show all users
          </Button>
        )}
      </CardHeader>
      <CardContent>
        {error && <p className="text-sm text-destructive">{error}</p>}
        {loading && (
          <p className="text-sm text-muted-foreground">Loading activity…</p>
        )}
        {!loading && !error && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="py-2 font-medium" />
                  <th className="py-2 font-medium">
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 hover:text-foreground"
                      aria-label={historySortLabel(sort, 'user')}
                      title={historySortLabel(sort, 'user')}
                      onClick={() => toggleSort('user')}
                    >
                      User {sortIcon('user')}
                    </button>
                  </th>
                  <th className="py-2 font-medium">Representation</th>
                  <th className="py-2 font-medium">Ward</th>
                  <th className="py-2 font-medium">
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 hover:text-foreground"
                      aria-label={historySortLabel(sort, 'lastLogin')}
                      title={historySortLabel(sort, 'lastLogin')}
                      onClick={() => toggleSort('lastLogin')}
                    >
                      Last login {sortIcon('lastLogin')}
                    </button>
                  </th>
                  <th className="py-2 font-medium text-right">Downloads</th>
                  <th className="py-2 font-medium text-right">Uploads</th>
                </tr>
              </thead>
              <tbody>
                {visibleUsers.map((user, index) => {
                  const isOpen = user.id === selectedId
                  const userEvents = isOpen
                    ? timeline.filter((event) => event.user_id === user.id)
                    : []
                  return (
                    <Fragment key={user.id}>
                      <tr
                        className={`border-b border-border cursor-pointer ${index % 2 === 1 ? 'bg-muted/50' : ''}`}
                        onClick={() => setSelectedId(isOpen ? null : user.id)}
                      >
                        <td className="py-2 w-6">
                          {isOpen
                            ? <ChevronDown size={14} />
                            : <ChevronRight size={14} />}
                        </td>
                        <td className="py-2 pr-4 font-medium">{user.username}</td>
                        <td className="py-2 pr-4 text-muted-foreground">
                          {REPRESENTATION_LABELS[user.representation]}
                        </td>
                        <td className="py-2 pr-4 text-muted-foreground">
                          {user.ward ?? '—'}
                        </td>
                        <td className="py-2 pr-4 text-muted-foreground">
                          {formatTimestamp(user.last_login)}
                        </td>
                        <td className="py-2 text-right tabular-nums">
                          {user.download_count}
                        </td>
                        <td className="py-2 text-right tabular-nums">
                          {user.upload_count}
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="border-b border-border bg-muted/30">
                          <td />
                          <td colSpan={6} className="py-2">
                            {userEvents.length === 0 ? (
                              <p className="text-xs text-muted-foreground">
                                No downloads or uploads recorded.
                              </p>
                            ) : (
                              <ul className="space-y-1">
                                {userEvents.map((event) => (
                                  <li
                                    key={event.id}
                                    className="flex items-center gap-3 text-xs"
                                  >
                                    <EventLabel event={event} />
                                    <span className="truncate flex-1">{event.file}</span>
                                    <span className="text-muted-foreground tabular-nums">
                                      {formatTimestamp(event.at)}
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </CollapsibleCard>
  )
}

interface ActivityRow {
  id: string
  name: string
  who: string
  when: string
}

function ActivityTable({
  title, empty, rows, collapsible = false,
}: {
  title: string
  empty: string
  rows: ActivityRow[]
  collapsible?: boolean
}) {
  if (collapsible) {
    return (
      <CollapsibleCard title={title} headerExtra={`${rows.length} entries`}>
        <CardContent>
          <ActivityTableBody empty={empty} rows={rows} />
        </CardContent>
      </CollapsibleCard>
    )
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <ActivityTableBody empty={empty} rows={rows} />
      </CardContent>
    </Card>
  )
}

function ActivityTableBody({ empty, rows }: { empty: string; rows: ActivityRow[] }) {
  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">{empty}</p>
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
            <th className="py-2 font-medium">File</th>
            <th className="py-2 font-medium">User</th>
            <th className="py-2 font-medium">When</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-b border-border last:border-0">
              <td className="py-2 pr-4 truncate max-w-xs">{row.name}</td>
              <td className="py-2 pr-4">{row.who}</td>
              <td className="py-2 text-muted-foreground">
                {formatDateTime(row.when)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
