/**
 * CCMS — ward councillor's complaints, pulled from the CCMS via the
 * Django gateway (PORTAL_PLAN.md §6.7). Filtering happens server-side on
 * the ward from the portal profile; the browser never touches Supabase.
 *
 * URL: /dashboard/complaints
 */

'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  createComplaint,
  escalateComplaint,
  fetchMyComplaints,
  fetchComplaintReplies,
  sendComplaintReply,
  type Complaint,
  type MyComplaints,
  type ReportReply,
} from '@/lib/api'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Inbox,
  MapPin,
  RefreshCw,
  AlertTriangle,
  Inbox as EmptyIcon,
  ClipboardList,
  Building,
  Flag,
  MessageSquare,
  Tag,
  Clock,
  ChevronDown,
  Plus,
  ArrowUpCircle,
  Loader2,
  Camera,
  BarChart3,
  X,
} from 'lucide-react'

/** A complaint may be escalated only once it has been open this long.
 *  Mirrors ESCALATION_WINDOW_HOURS in python/complaints/client.py — the
 *  server is authoritative and re-checks on every escalation. */
const ESCALATION_WINDOW_HOURS = 72
const HOURS_TO_MS = 60 * 60 * 1000

/** Statuses that are already past the point of escalating. The CMS stores
 *  lowercase camel-style values (submitted, inProgress, closed, resolved). */
const FINAL_STATUSES = new Set(['resolved', 'closed'])

/** Escalation raises priority to 'urgent' — the CMS has no 'escalated'
 *  status, and `priority` is the only column that signals urgency. */
const ESCALATED_PRIORITY = 'urgent'

/** Evidence limits. Mirrors MAX_PHOTO_BYTES / PHOTO_CONTENT_TYPES in
 *  python/complaints/client.py so the browser can refuse early and the
 *  server never sees a photo it would reject anyway. */
const MAX_PHOTO_BYTES = 5 * 1024 * 1024
const ACCEPTED_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp']

/** Browser GPS budget, and our own safety net for when a browser ignores it. */
const PIN_REQUEST_MS = 10_000
const PIN_WATCHDOG_MS = 12_000

function hoursOpen(complaint: Complaint): number | null {
  const stamp = complaint.date_reported || complaint.created_at
  if (!stamp) return null
  const opened = new Date(stamp).getTime()
  if (Number.isNaN(opened)) return null
  return (Date.now() - opened) / HOURS_TO_MS
}

/** Can this complaint be escalated right now? */
function isEscalatable(complaint: Complaint): boolean {
  if (FINAL_STATUSES.has((complaint.status || '').toLowerCase())) return false
  if ((complaint.priority || '').toLowerCase() === ESCALATED_PRIORITY) {
    return false
  }
  const age = hoursOpen(complaint)
  return age !== null && age >= ESCALATION_WINDOW_HOURS
}

/** Categories that exist on the live complaints table. */
const COMPLAINT_CATEGORIES = [
  'Water',
  'Electricity',
  'Waste & refuse',
  'Sanitation',
  'Roads & stormwater',
  'Billing & accounts',
  'Housing',
  'Emergency & disaster',
  'Public safety & by-laws',
  'Community facilities',
  'Parks & cemeteries',
  'Other',
]

/** CMS status lifecycle (§6.7) → badge variant. The CMS stores lowercase
 *  camel-style values; older Title Case spellings are tolerated too. */
const STATUS_VARIANT: Record<string, 'default' | 'secondary' | 'outline' | 'destructive'> = {
  submitted: 'outline',
  received: 'outline',
  new: 'outline',
  assigned: 'secondary',
  inprogress: 'secondary',
  resolved: 'default',
  completed: 'default',
  closed: 'default',
}

function statusVariant(status: string) {
  if (!status) return 'secondary'
  return STATUS_VARIANT[status.toLowerCase().replace(/[\s_-]/g, '')] ?? 'secondary'
}

const PRIORITY_VARIANT: Record<string, 'default' | 'secondary' | 'outline' | 'destructive'> = {
  normal: 'outline',
  urgent: 'destructive',
}

function priorityVariant(priority: string) {
  return PRIORITY_VARIANT[priority] ?? 'secondary'
}

const AREA_VARIANT: Record<string, 'default' | 'secondary' | 'outline' | 'destructive'> = {
  'Ward 1': 'outline',
  'Ward 2': 'outline',
  'Ward 3': 'secondary',
  'Ward 4': 'secondary',
}

function areaVariant(area: string) {
  return AREA_VARIANT[area] ?? 'secondary'
}

/** CMS channel values → badge variant. `app` marks Individual complaints
 *  (logged by the resident), `councillor` marks Cluster complaints (logged
 *  by a ward councillor through ECoP). */
const CHANNEL_VARIANT: Record<string, 'default' | 'secondary' | 'outline' | 'destructive'> = {
  app: 'outline',
  website: 'outline',
  phone: 'secondary',
  whatsapp: 'secondary',
  councillor: 'default',
}

function channelVariant(channel: string) {
  return CHANNEL_VARIANT[channel?.toLowerCase()] ?? 'secondary'
}

/** Human label for the complaint's channel. */
function channelLabel(channel: string): string {
  switch ((channel || '').toLowerCase()) {
    case 'app':
      return 'Individual (app)'
    case 'councillor':
      return 'Cluster (ECoP)'
    case 'website':
      return 'Website'
    case 'phone':
      return 'Phone'
    case 'whatsapp':
      return 'WhatsApp'
    default:
      return channel || 'Unknown'
  }
}

/** A complaint is a Cluster one only when a ward councillor logged it
 *  through ECoP (`received_via = 'councillor'`). Every other channel — app,
 *  website, phone, whatsapp — was raised by a resident, so it is Individual. */
type ComplaintGroup = 'individual' | 'cluster'

function complaintGroup(complaint: Complaint): ComplaintGroup {
  return (complaint.received_channel || '').toLowerCase() === 'councillor'
    ? 'cluster'
    : 'individual'
}

const COMPLAINT_TABS: ReadonlyArray<{
  key: ComplaintGroup
  label: string
  hint: string
}> = [
  { key: 'individual', label: 'Individual', hint: 'Logged by residents' },
  { key: 'cluster', label: 'Cluster', hint: 'Logged by you via ECoP' },
]

// ─── Ward analytics ─────────────────────────────────────────────────
//
// Everything here is derived from the rows the page already holds, so the
// panel costs no extra request. Counts therefore describe at most the most
// recent `complaint_limit` rows the gateway returned.

const STATUS_ORDER = ['submitted', 'inProgress', 'closed', 'resolved'] as const

const STATUS_BAR_COLOUR: Record<string, string> = {
  submitted: 'bg-amber-500',
  inprogress: 'bg-blue-500',
  closed: 'bg-emerald-600',
  resolved: 'bg-emerald-400',
}

interface ComplaintStats {
  total: number
  open: number
  needsEscalation: number
  overdue72h: number
  overdue30d: number
  medianAgeDays: number | null
  urgent: number
  categories: Array<{ name: string; count: number }>
  statuses: Array<{ name: string; count: number; colour: string }>
}

function median(values: number[]): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle]
}

function computeComplaintStats(complaints: Complaint[]): ComplaintStats {
  const ages: number[] = []
  const categoryCounts = new Map<string, number>()
  const statusCounts = new Map<string, number>()
  let open = 0
  let needsEscalation = 0
  let overdue72h = 0
  let overdue30d = 0
  let urgent = 0

  for (const complaint of complaints) {
    const age = hoursOpen(complaint)
    if (age !== null) {
      ages.push(age / 24)
      if (age >= ESCALATION_WINDOW_HOURS) overdue72h += 1
      if (age >= 30 * 24) overdue30d += 1
    }

    const status = (complaint.status || '').toLowerCase()
    if (status === 'submitted' || status === 'inprogress') open += 1
    if ((complaint.priority || '').toLowerCase() === ESCALATED_PRIORITY) {
      urgent += 1
    }
    if (isEscalatable(complaint)) needsEscalation += 1

    const category = complaint.issue_type || complaint.department || 'Unspecified'
    categoryCounts.set(category, (categoryCounts.get(category) ?? 0) + 1)
    statusCounts.set(status || 'unknown', (statusCounts.get(status || 'unknown') ?? 0) + 1)
  }

  return {
    total: complaints.length,
    open,
    needsEscalation,
    overdue72h,
    overdue30d,
    medianAgeDays: median(ages),
    urgent,
    categories: [...categoryCounts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5),
    statuses: STATUS_ORDER.map((status) => ({
      name: status,
      count: statusCounts.get(status.toLowerCase()) ?? 0,
      colour: STATUS_BAR_COLOUR[status.toLowerCase()] ?? 'bg-muted-foreground',
    })),
  }
}

const PRIORITIES = [
  { value: 'normal', label: 'Normal' },
  { value: 'urgent', label: 'Urgent' },
] as const

type ComplaintPriority = typeof PRIORITIES[number]['value']

function NewComplaintForm({
  ward,
  onCreated,
  onCancel,
}: {
  ward: number
  onCreated: (referenceNumber: string) => Promise<void> | void
  onCancel: () => void
}) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState(COMPLAINT_CATEGORIES[0])
  const [issueType, setIssueType] = useState('')
  const [department, setDepartment] = useState('')
  const [address, setAddress] = useState('')
  const [priority, setPriority] = useState<ComplaintPriority>('normal')
  const [photo, setPhoto] = useState<File | null>(null)
  const [photoPreview, setPhotoPreview] = useState<string | null>(null)
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null)
  const [locating, setLocating] = useState(false)
  const [evidenceError, setEvidenceError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const clearPhoto = () => {
    setPhoto(null)
    setPhotoPreview((current) => {
      if (current) URL.revokeObjectURL(current)
      return null
    })
  }

  const handlePickPhoto = (file: File | null) => {
    setEvidenceError(null)
    if (!file) {
      clearPhoto()
      return
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setEvidenceError('Photo must be 5 MB or smaller.')
      return
    }
    if (!ACCEPTED_PHOTO_TYPES.includes(file.type)) {
      setEvidenceError('Photo must be a JPEG, PNG or WebP image.')
      return
    }
    setPhotoPreview((current) => {
      if (current) URL.revokeObjectURL(current)
      return URL.createObjectURL(file)
    })
    setPhoto(file)
  }

  /** Ask the browser for the pin. Never fails the form — a denied or
   *  unavailable GPS simply leaves coords null and the row stores NULL.
   *
   *  A watchdog is required rather than trusting the browser's own
   *  timeout: some environments never invoke either callback (GPS off,
   *  permission prompt left hanging), which would leave the button stuck
   *  on "Locating…" and block the form indefinitely. */
  const handlePinLocation = () => {
    if (!('geolocation' in navigator)) {
      setEvidenceError('This browser cannot report a location.')
      return
    }

    setLocating(true)
    setEvidenceError(null)

    const settle = () => {
      clearTimeout(guard)
      setLocating(false)
    }
    const guard = setTimeout(() => {
      setLocating(false)
      setEvidenceError(
        'No location came back — try again or submit without a pin.',
      )
    }, PIN_WATCHDOG_MS)

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setCoords({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        })
        setEvidenceError(null)
        settle()
      },
      (error) => {
        setEvidenceError(
          error.code === error.PERMISSION_DENIED
            ? 'Location permission was declined — you can still submit.'
            : 'Could not get a location. Try again or submit without it.',
        )
        settle()
      },
      { enableHighAccuracy: true, timeout: PIN_REQUEST_MS, maximumAge: 0 },
    )
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setFormError(null)
    try {
      const created = await createComplaint({
        title,
        description,
        category,
        location_address: address,
        issue_type: issueType || undefined,
        assigned_department: department || undefined,
        priority,
        photo,
        latitude: coords?.lat ?? null,
        longitude: coords?.lng ?? null,
      })
      await onCreated(created.reference_number || 'submitted')
    } catch (e) {
      setFormError((e as Error).message.replace('API: ', ''))
    } finally {
      setSaving(false)
    }
  }

  const fieldClass =
    'w-full rounded-md border border-input bg-background px-3 py-2 text-sm ' +
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">
          Log a complaint for ward {ward}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-3">
          {formError && (
            <p className="text-sm text-destructive">{formError}</p>
          )}
          <div>
            <label htmlFor="complaint-title" className="text-sm font-medium block mb-1">
              Subject
            </label>
            <Input
              id="complaint-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Burst water pipe on Kromdraai Road"
              maxLength={200}
              required
              disabled={saving}
            />
          </div>
          <div>
            <label htmlFor="complaint-description" className="text-sm font-medium block mb-1">
              Description
            </label>
            <textarea
              id="complaint-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={4}
              maxLength={2000}
              required
              disabled={saving}
              className={fieldClass}
              placeholder="What is wrong, and where?"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="complaint-category" className="text-sm font-medium block mb-1">
                Category
              </label>
              <select
                id="complaint-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                disabled={saving}
                className={fieldClass}
              >
                {COMPLAINT_CATEGORIES.map((option) => (
                  <option key={option} value={option}>{option}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="complaint-issue" className="text-sm font-medium block mb-1">
                Issue type
              </label>
              <Input
                id="complaint-issue"
                value={issueType}
                onChange={(e) => setIssueType(e.target.value)}
                placeholder="e.g. Burst pipe"
                maxLength={100}
                disabled={saving}
              />
            </div>
            <div>
              <label htmlFor="complaint-department" className="text-sm font-medium block mb-1">
                Department
              </label>
              <Input
                id="complaint-department"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                placeholder="Optional"
                maxLength={100}
                disabled={saving}
              />
            </div>
            <div>
              <label htmlFor="complaint-address" className="text-sm font-medium block mb-1">
                Affected street
              </label>
              <Input
                id="complaint-address"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="e.g. 14 Kromdraai Road"
                maxLength={255}
                required
                disabled={saving}
              />
            </div>
            <div>
              <label htmlFor="complaint-priority" className="text-sm font-medium block mb-1">
                Priority
              </label>
              <select
                id="complaint-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as ComplaintPriority)}
                disabled={saving}
                className={fieldClass}
              >
                {PRIORITIES.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Evidence — both optional, both NULL in the CMS when absent */}
          <fieldset className="space-y-2 pt-1">
            <legend className="text-sm font-medium mb-1">
              Evidence <span className="text-muted-foreground font-normal">(optional)</span>
            </legend>
            <div className="flex flex-wrap items-center gap-2">
              <label
                htmlFor="complaint-photo"
                className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-md border border-input bg-background px-3 text-sm font-medium hover:bg-accent"
              >
                <Camera size={14} />
                {photo ? 'Replace photo' : 'Add photo'}
              </label>
              <input
                id="complaint-photo"
                type="file"
                accept={ACCEPTED_PHOTO_TYPES.join(',')}
                className="hidden"
                disabled={saving}
                onChange={(e) => handlePickPhoto(e.target.files?.[0] ?? null)}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handlePinLocation}
                disabled={saving || locating}
              >
                <MapPin size={14} className="mr-1" />
                {locating ? 'Locating…' : coords ? 'Pin captured' : 'Pin my location'}
              </Button>
              {photo && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={clearPhoto}
                  disabled={saving}
                >
                  Remove photo
                </Button>
              )}
            </div>

            {photoPreview && (
              <div className="relative inline-block">
                {/* blob: from createObjectURL — next/image cannot optimise
                    a local object URL, and this is a throwaway preview. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photoPreview}
                  alt="Complaint evidence preview"
                  className="h-24 w-24 rounded-md border object-cover"
                />
              </div>
            )}

            <p className="text-xs text-muted-foreground">
              {coords
                ? `Pinned: ${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`
                : 'No pin — the browser will only report a location once you allow it.'}
            </p>

            {evidenceError && (
              <p className="text-sm text-destructive">{evidenceError}</p>
            )}
          </fieldset>

          <div className="flex items-center gap-2 pt-1">
            <Button
              type="submit"
              size="sm"
              className="bg-green-600 text-white hover:bg-green-700"
              disabled={saving || !title.trim() || !description.trim() || !address.trim()}
            >
              {saving ? <Loader2 size={14} className="mr-1 animate-spin" /> : <Plus size={14} className="mr-1" />}
              {saving ? 'Submitting…' : 'Submit complaint'}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onCancel}
              disabled={saving}
            >
              Cancel
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}

/** Ward health at a glance. Purely derived from the rows already fetched —
 *  no extra request — so it summarises the current page of results. */
function ComplaintStatsPanel({
  stats,
  total,
  filtered,
  onToggleFilter,
}: {
  stats: ComplaintStats
  /** Rows matching this ward in the CMS; may exceed what was fetched. */
  total: number
  filtered: boolean
  onToggleFilter: () => void
}) {
  const overdueShare = stats.total > 0
    ? Math.round((stats.overdue72h / stats.total) * 100)
    : 0
  const maxCategory = stats.categories[0]?.count ?? 1
  const truncated = total > stats.total

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">
              Open
            </p>
            <p className="text-2xl font-bold mt-1">
              {stats.open}
              <span className="text-sm font-normal text-muted-foreground">
                {' '}/ {stats.total}
              </span>
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              Not yet closed or resolved
            </p>
          </CardContent>
        </Card>

        <Card
          className={filtered ? 'ring-2 ring-orange-500' : undefined}
        >
          <CardContent className="p-4">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">
              Needs escalation
            </p>
            <p className="text-2xl font-bold mt-1 text-orange-600">
              {stats.needsEscalation}
            </p>
            <button
              type="button"
              onClick={onToggleFilter}
              disabled={stats.needsEscalation === 0}
              className="mt-1 text-xs font-medium underline-offset-2 hover:underline disabled:opacity-50 disabled:no-underline"
            >
              {filtered ? 'Show all complaints' : 'Show only these'}
            </button>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">
              Overdue 72h+
            </p>
            <p className="text-2xl font-bold mt-1">
              {stats.overdue72h}
              <span className="text-sm font-normal text-muted-foreground">
                {' '}({overdueShare}%)
              </span>
            </p>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full bg-orange-500"
                style={{ width: `${overdueShare}%` }}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">
              Median age
            </p>
            <p className="text-2xl font-bold mt-1">
              {stats.medianAgeDays === null
                ? '—'
                : `${stats.medianAgeDays.toFixed(1)}d`}
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              {stats.urgent} escalated urgent
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Most reported</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {stats.categories.length === 0 ? (
              <p className="text-sm text-muted-foreground">No data yet.</p>
            ) : (
              stats.categories.map(({ name, count }) => (
                <div key={name} className="space-y-1">
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="truncate">{name}</span>
                    <span className="tabular-nums text-muted-foreground">
                      {count}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full bg-primary"
                      style={{ width: `${(count / maxCategory) * 100}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">By status</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="flex h-3 w-full overflow-hidden rounded-full bg-muted">
              {stats.statuses.map(({ name, count, colour }) =>
                count > 0 ? (
                  <div
                    key={name}
                    className={colour}
                    style={{ width: `${(count / stats.total) * 100}%` }}
                    title={`${name}: ${count}`}
                  />
                ) : null,
              )}
            </div>
            <ul className="space-y-1">
              {stats.statuses.map(({ name, count, colour }) => (
                <li
                  key={name}
                  className="flex items-center justify-between text-xs"
                >
                  <span className="flex items-center gap-2">
                    <span className={`h-2 w-2 rounded-full ${colour}`} />
                    {name}
                  </span>
                  <span className="tabular-nums text-muted-foreground">
                    {count}
                  </span>
                </li>
              ))}
            </ul>
            {truncated && (
              <p className="pt-1 text-xs text-muted-foreground">
                Figures cover the newest {stats.total} of {total} complaints in
                this ward.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function ComplaintReplies({
  complaintId,
  isCluster,
}: {
  complaintId: number
  isCluster: boolean
}) {
  const [replies, setReplies] = useState<ReportReply[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)

  useEffect(() => {
    fetchComplaintReplies(complaintId)
      .then(setReplies)
      .catch((e) => setError((e as Error).message))
      .finally(() => setLoading(false))
  }, [complaintId])

  async function handleSend(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const body = draft.trim()
    if (!body) return

    setSending(true)
    setSendError(null)
    try {
      await sendComplaintReply(complaintId, body)
      setDraft('')
      setReplies(await fetchComplaintReplies(complaintId))
    } catch (e) {
      setSendError((e as Error).message)
    } finally {
      setSending(false)
    }
  }

  if (loading) {
    return <p className="text-sm text-muted-foreground p-4">Loading replies...</p>
  }
  if (error) {
    return <p className="text-sm text-destructive p-4">{error}</p>
  }

  return (
    <div className="p-4 border-t">
      {replies.length === 0 ? (
        <p className="text-sm text-muted-foreground">No replies yet.</p>
      ) : (
        <div className="space-y-3">
          {replies.map((reply) => (
            <div
              key={reply.created_at}
              className={`flex items-start gap-2 ${reply.from_staff ? 'justify-end' : ''}`}
            >
              <div
                className={`p-2 rounded-lg ${
                  reply.from_staff ? 'bg-green-600 text-white' : 'bg-muted'
                }`}
              >
                <p className="text-sm">{reply.body}</p>
                <p className="text-xs text-green-900 mt-1">
                  {new Date(reply.created_at).toLocaleString()}
                  {' '} - <span className="text-green-800">{reply.author_name}</span>
                </p>
              </div>
            </div>
          ))}
        </div>
      )}
      {isCluster && (
        <div className="mt-4 rounded-md border bg-background p-3">
          <p className="mb-2 text-sm font-medium flex items-center gap-2">
            <MessageSquare size={14} /> Chat with CCMS Agent
          </p>
          <form className="flex gap-2" onSubmit={handleSend}>
            <Input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Type a message to the CCMS Agent..."
              maxLength={2000}
              disabled={sending}
              aria-label="Chat message for CCMS Agent"
            />
            <Button type="submit" disabled={sending || !draft.trim()}>
              {sending ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                'Send'
              )}
            </Button>
          </form>
        </div>
      )}
      {sendError && <p className="mt-2 text-sm text-destructive">{sendError}</p>}
    </div>
  )
}

interface ComplaintCardProps {
  complaint: Complaint
  expanded: boolean
  onToggle: () => void
  escalating: boolean
  onEscalate: () => void
}

function ComplaintCard({
  complaint: c,
  expanded,
  onToggle,
  escalating,
  onEscalate,
}: ComplaintCardProps) {
  return (
    <div className="rounded-lg border bg-card text-card-foreground shadow-sm">
      <button className="w-full text-left" onClick={onToggle}>
        <CardHeader className="pb-2">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <CardTitle className="text-base">{c.subject}</CardTitle>
              <div className="flex flex-wrap items-center gap-2 mt-1">
                <Badge variant="outline" className="gap-1 pl-1 pr-2">
                  <ClipboardList size={12} className="text-muted-foreground" />
                  <span className="font-mono text-xs font-normal text-foreground">
                    {c.reference_number}
                  </span>
                </Badge>
                {c.department && (
                  <Badge variant="secondary" className="gap-1 pl-1 pr-2">
                    <Building size={12} className="text-muted-foreground" />
                    <span className="text-xs font-normal text-foreground">
                      {c.department}
                    </span>
                  </Badge>
                )}
                {c.issue_type && (
                  <Badge variant="secondary" className="gap-1 pl-1 pr-2">
                    <Tag size={12} className="text-muted-foreground" />
                    <span className="text-xs font-normal text-foreground">
                      {c.issue_type}
                    </span>
                  </Badge>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant={statusVariant(c.status)}>{c.status}</Badge>
              <ChevronDown
                className={`transform transition-transform ${
                  expanded ? 'rotate-180' : ''
                }`}
                size={16}
              />
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-0">
          <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
            {c.date_reported && (
              <span className="flex items-center gap-1">
                <Clock size={12} />
                Reported{' '}
                {new Date(c.date_reported).toLocaleString('default', {
                  year: 'numeric',
                  month: 'short',
                  day: 'numeric',
                  hour: 'numeric',
                  minute: 'numeric',
                  hour12: true,
                })}
              </span>
            )}
            {c.priority && (
              <Badge variant={priorityVariant(c.priority)} className="gap-1">
                <Flag size={12} />
                {c.priority.toLowerCase() === 'urgent'
                  ? 'Escalated (urgent)'
                  : 'Priority: normal'}
              </Badge>
            )}
            {c.area && (
              <Badge variant={areaVariant(c.area)} className="gap-1">
                <MapPin size={12} /> {c.area}
              </Badge>
            )}
            {c.received_channel && (
              <Badge variant={channelVariant(c.received_channel)} className="gap-1">
                <MessageSquare size={12} /> {channelLabel(c.received_channel)}
              </Badge>
            )}
          </div>
          {c.description && (
            <p className="text-sm mt-2 text-muted-foreground line-clamp-2">
              {c.description}
            </p>
          )}
        </CardContent>
      </button>
      {isEscalatable(c) && (
        <div className="px-4 pb-3 -mt-1">
          <Button
            size="sm"
            className="w-full bg-orange-500 text-white hover:bg-orange-600"
            disabled={escalating}
            onClick={onEscalate}
          >
            {escalating ? (
              <Loader2 size={14} className="mr-1 animate-spin" />
            ) : (
              <ArrowUpCircle size={14} className="mr-1" />
            )}
            {escalating
              ? 'Escalating…'
              : `Escalate (open ${Math.floor(hoursOpen(c) ?? 0)}h)`}
          </Button>
        </div>
      )}
      {expanded && (
        <ComplaintReplies
          complaintId={c.id}
          isCluster={complaintGroup(c) === 'cluster'}
        />
      )}
    </div>
  )
}

export default function ComplaintsPage() {
  const router = useRouter()
  const [data, setData] = useState<MyComplaints | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [selectedComplaint, setSelectedComplaint] = useState<number | null>(null)
  const [activeTab, setActiveTab] = useState<ComplaintGroup>('individual')
  const [escalationOnly, setEscalationOnly] = useState(false)
  const [showStats, setShowStats] = useState(true)
  const [showNewForm, setShowNewForm] = useState(false)
  const [escalatingId, setEscalatingId] = useState<number | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const load = async () => {
    setRefreshing(true)
    setError(null)
    try {
      setData(await fetchMyComplaints())
    } catch (e) {
      const message = (e as Error).message
      setError(
        message.includes('Not authenticated')
          ? 'auth'
          : message.replace('API: ', ''),
      )
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  useEffect(() => {
    let cancelled = false
    fetchMyComplaints().then((result) => {
      if (!cancelled) setData(result)
    }).catch((e: unknown) => {
      if (cancelled) return
      const message = (e as Error).message
      setError(
        message.includes('Not authenticated')
          ? 'auth'
          : message.replace('API: ', ''),
      )
    }).finally(() => {
      if (!cancelled) setLoading(false)
    })
    return () => { cancelled = true }
  }, [])

  const handleEscalate = async (complaint: Complaint) => {
    setEscalatingId(complaint.id)
    setError(null)
    setNotice(null)
    try {
      await escalateComplaint(complaint.id)
      setNotice(
        `${complaint.reference_number} escalated — priority raised to urgent.`,
      )
      await load()
    } catch (e) {
      setError((e as Error).message.replace('API: ', ''))
    } finally {
      setEscalatingId(null)
    }
  }

  if (error === 'auth') {
    router.push('/login')
    return null
  }

  if (loading) {
    return (
      <div className="p-6 space-y-4">
        {[...Array(3)].map((_, i) => (
          <Card key={i}>
            <CardContent className="p-6">
              <div className="animate-pulse h-6 bg-muted rounded w-48" />
            </CardContent>
          </Card>
        ))}
      </div>
    )
  }

  const complaints = data?.results ?? []

  const complaintsByTab: Record<ComplaintGroup, Complaint[]> = {
    individual: complaints.filter((c) => complaintGroup(c) === 'individual'),
    cluster: complaints.filter((c) => complaintGroup(c) === 'cluster'),
  }

  // "Show only these" narrows the active tab to complaints that are past the
  // escalation window and still open — the ones a councillor can act on now.
  const visibleComplaints = escalationOnly
    ? complaintsByTab[activeTab].filter(isEscalatable)
    : complaintsByTab[activeTab]

  const stats = computeComplaintStats(complaints)

  const switchTab = (tab: ComplaintGroup) => {
    setActiveTab(tab)
    // A complaint expanded in one tab must not stay expanded in the other.
    setSelectedComplaint(null)
  }

  const toggleEscalationFilter = () => {
    setEscalationOnly((on) => !on)
    setSelectedComplaint(null)
  }

  return (
    <div className="p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">CCMS</h1>
          <p className="text-xs font-medium text-orange-500">
            Complaints Management
          </p>
          <p className="text-sm text-muted-foreground mt-1">
            {data?.ward
              ? `Ward ${data.ward} — refreshed from the complaint system`
              : 'Complaints assigned to your ward'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {data?.ward != null && (
            <Badge variant="outline" className="gap-1">
              <MapPin size={12} /> Ward {data.ward}
            </Badge>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => void load()}
            disabled={refreshing}
          >
            <RefreshCw size={14} className="mr-1" />
            {refreshing ? 'Refreshing…' : 'Refresh'}
          </Button>
          {data?.ward != null && (
            <Button
              size="sm"
              className="bg-green-600 text-white hover:bg-green-700"
              onClick={() => {
                setShowNewForm((open) => !open)
                setNotice(null)
              }}
            >
              {showNewForm ? <X size={14} className="mr-1" /> : <Plus size={14} className="mr-1" />}
              {showNewForm ? 'Cancel' : 'New Complaint'}
            </Button>
          )}
        </div>
      </div>

      {showNewForm && data?.ward != null && (
        <NewComplaintForm
          ward={data.ward}
          onCreated={async (reference) => {
            setShowNewForm(false)
            setNotice(`Complaint ${reference} logged for ward ${data.ward}.`)
            await load()
          }}
          onCancel={() => setShowNewForm(false)}
        />
      )}

      {notice && (
        <div className="p-3 bg-green-600/10 text-green-700 text-sm rounded-lg">
          {notice}
        </div>
      )}

      {error && error !== 'auth' && (
        <div className="p-4 bg-destructive/10 text-destructive rounded-lg flex items-start gap-2">
          <AlertTriangle size={18} className="mt-0.5 shrink-0" />
          <div>
            <p className="text-sm font-medium">
              Complaint system unavailable
            </p>
            <p className="text-sm mt-1">{error}</p>
          </div>
        </div>
      )}

      {data?.ward == null && (
        <Card>
          <CardContent className="p-6 text-center space-y-2">
            <Inbox size={32} className="mx-auto text-muted-foreground" />
            <p className="font-medium">No ward assigned to your profile</p>
            <p className="text-sm text-muted-foreground">
              Ask the superadmin to set your ward — complaints are matched to
              your ward number, so we cannot fetch any until then.
            </p>
          </CardContent>
        </Card>
      )}

      {data?.ward != null && !error && complaints.length === 0 && (
        <Card>
          <CardContent className="p-6 text-center space-y-2">
            <EmptyIcon size={32} className="mx-auto text-muted-foreground" />
            <p className="font-medium">No complaints in ward {data.ward}</p>
            <p className="text-sm text-muted-foreground">
              Nothing has been logged for your ward yet.
            </p>
          </CardContent>
        </Card>
      )}

      {complaints.length > 0 && (
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => setShowStats((on) => !on)}
            aria-expanded={showStats}
            className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            <BarChart3 size={14} />
            Ward overview
            <ChevronDown
              size={14}
              className={`transition-transform ${showStats ? 'rotate-180' : ''}`}
            />
          </button>
          {showStats && (
            <ComplaintStatsPanel
              stats={stats}
              total={data?.total ?? stats.total}
              filtered={escalationOnly}
              onToggleFilter={toggleEscalationFilter}
            />
          )}
        </div>
      )}

      {complaints.length > 0 && (
        <div
          role="tablist"
          aria-label="Complaint type"
          className="flex w-fit gap-1 rounded-lg border bg-muted/40 p-1"
        >
          {COMPLAINT_TABS.map((tab) => {
            const selected = activeTab === tab.key
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={selected}
                title={tab.hint}
                onClick={() => switchTab(tab.key)}
                className={`flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                  selected
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {tab.label}
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold ${
                    selected
                      ? 'bg-primary/10 text-primary'
                      : 'bg-muted text-muted-foreground'
                  }`}
                >
                  {complaintsByTab[tab.key].length}
                </span>
              </button>
            )
          })}
        </div>
      )}

      {escalationOnly && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Badge className="gap-1 bg-orange-500 text-white hover:bg-orange-500">
            <ArrowUpCircle size={12} /> Needs escalation
          </Badge>
          <span className="text-muted-foreground">
            {visibleComplaints.length} in {activeTab}
          </span>
          <Button variant="ghost" size="sm" onClick={toggleEscalationFilter}>
            <X size={12} className="mr-1" /> Clear
          </Button>
        </div>
      )}

      {complaints.length > 0 && visibleComplaints.length === 0 && (
        <Card>
          <CardContent className="p-6 text-center space-y-2">
            <EmptyIcon size={32} className="mx-auto text-muted-foreground" />
            <p className="font-medium">
              {escalationOnly
                ? `Nothing to escalate in ${activeTab}`
                : `No ${activeTab} complaints in ward ${data?.ward}`}
            </p>
            <p className="text-sm text-muted-foreground">
              {escalationOnly
                ? 'Every complaint here is either already escalated, closed, or still within the 72-hour window.'
                : activeTab === 'cluster'
                  ? 'Cluster complaints are the ones you log here through ECoP.'
                  : 'Individual complaints come from residents via the CMS app, website, phone, or WhatsApp.'}
            </p>
            {escalationOnly && (
              <Button variant="outline" size="sm" onClick={toggleEscalationFilter}>
                Show all {activeTab} complaints
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      {visibleComplaints.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          {visibleComplaints.map((c) => (
            <ComplaintCard
              key={c.id}
              complaint={c}
              expanded={selectedComplaint === c.id}
              onToggle={() =>
                setSelectedComplaint(selectedComplaint === c.id ? null : c.id)
              }
              escalating={escalatingId === c.id}
              onEscalate={() => void handleEscalate(c)}
            />
          ))}
        </div>
      )}
    </div>
  )
}