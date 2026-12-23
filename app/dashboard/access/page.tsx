/**
 * Access page — superadmin manages users, capabilities, and employee numbers.
 * URL: /dashboard/access
 */

'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  createUser,
  fetchUserAccess,
  GROUP_CATEGORY_LABELS,
  impersonateUser,
  updateUserAccess,
  type Capabilities,
  type GroupCategory,
  type Representation,
  type UserAccess,
  type UserAccessChanges,
} from '@/lib/api'
import { useAuth } from '@/components/auth-provider'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
  PencilLine,
  Search,
  ShieldCheck,
  UserCog,
  UserPlus,
  Users,
  X,
} from 'lucide-react'

type CapabilityField = keyof Capabilities

const CAPABILITY_LABELS: Record<CapabilityField, string> = {
  view_teams: 'Teams',
  manage_teams: 'Manage committees',
  share_files: 'Sharing',
  comment_on_files: 'Comments',
  rate_files: 'Ratings',
  edit_employee_numbers: 'Employee No.',
  manage_access: 'Access admin',
  manage_content: 'Manage content',
  view_meetings: 'Calendar',
  manage_meetings: 'Manage meetings',
  archive_meetings: 'Meeting archive',
  view_platform_stats: 'Platform analytics',
  view_document_health: 'Health report',
  view_complaints: 'Complaints',
  escalate_complaints: 'Escalate complaints',
  use_service_requests: 'Service requests',
  switch_wards: 'Switch wards',
}

const CAPABILITY_FIELDS = Object.keys(CAPABILITY_LABELS) as CapabilityField[]
const SUPERUSER_EDITABLE_CAPABILITIES = new Set<CapabilityField>([
  'view_complaints',
  'escalate_complaints',
  'use_service_requests',
])
const SEARCH_DEBOUNCE_MS = 300
/** Emalahleni Local Municipality has 36 wards (MP312 roster, wards 1–36). */
const WARDS = Array.from({ length: 36 }, (_, index) => index + 1)

type SortDirection = 'asc' | 'desc'

interface SortState {
  key: 'username' | 'ward'
  direction: SortDirection
}

/** Clicking a column cycles: sort ascending → sort descending → no sort
 *  (the server's username order). */
function nextSortFor(sort: SortState | null, header: 'username' | 'ward'): SortState | null {
  if (!sort || sort.key !== header) {
    return { key: header, direction: 'asc' }
  }
  return sort.direction === 'asc' ? { key: header, direction: 'desc' } : null
}

function sortAriaLabel(sort: SortState | null, header: 'username' | 'ward'): string {
  const name = header === 'ward' ? 'ward' : 'username'
  if (!sort || sort.key !== header) return `Sort by ${name}`
  return sort.direction === 'asc'
    ? `Sort by ${name}, ascending`
    : `Sort by ${name}, descending`
}

function employeeSummary(row: UserAccess): string {
  const employee = row.employee_number || 'No employee number'
  const cell = row.cell_number || 'No cell number'
  return `${employee} · ${cell}`
}

const REPRESENTATION_LABELS: Record<Representation, string> = {
  ward: 'Ward councillor',
  pr: 'Proportional rep.',
  '': 'Not a councillor',
}

function initialOf(username: string): string {
  return (username.charAt(0) || '?').toUpperCase()
}

/** "Moosa Ahmed Bham" → "Bham M A": surname first, then given-name initials. */
function surnameWithInitials(row: UserAccess): string {
  const givenInitials = row.first_name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase())
    .join(' ')
  if (!row.last_name) return row.first_name
  return givenInitials ? `${row.last_name} ${givenInitials}` : row.last_name
}

function isWardCouncillor(row: UserAccess): boolean {
  return row.representation === 'ward'
}

function wardSummary(row: UserAccess): string {
  return row.ward == null ? 'No ward assigned' : `Ward ${row.ward}`
}

/** Unassigned wards sort last in both directions so the list reads
 *  1, 2, 3, … then blanks (or … 3, 2, 1 then blanks descending). */
function compareByWard(a: UserAccess, b: UserAccess): number {
  if (a.ward == null || b.ward == null) {
    if (a.ward == null && b.ward == null) return a.username.localeCompare(b.username)
    return a.ward == null ? 1 : -1
  }
  const byWard = a.ward - b.ward
  return byWard !== 0 ? byWard : a.username.localeCompare(b.username)
}

function sortUsers(users: UserAccess[], sort: SortState | null): UserAccess[] {
  if (!sort) return users
  const sorted = [...users]
  const direction = sort.direction === 'asc' ? 1 : -1
  if (sort.key === 'ward') {
    // Keep blanks last: reverse only the assigned-ward comparison.
    sorted.sort((a, b) => {
      if (a.ward == null || b.ward == null) return compareByWard(a, b)
      return direction * compareByWard(a, b)
    })
    return sorted
  }
  sorted.sort((a, b) => direction * a.username.localeCompare(b.username))
  return sorted
}

export default function AccessPage() {
  const [users, setUsers] = useState<UserAccess[]>([])
  const [loading, setLoading] = useState(true)
  const [currentBusId, setBusyId] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [employeeDraft, setEmployeeDraft] = useState('')
  const [editingWardId, setEditingWardId] = useState<number | null>(null)
  const [wardDraft, setWardDraft] = useState('')
  const [newUsername, setNewUsername] = useState('')
  const [newEmail, setNewEmail] = useState('')
  const [newEmployeeNumber, setNewEmployeeNumber] = useState('')
  const [newCellNumber, setNewCellNumber] = useState('')
  const [creating, setCreating] = useState(false)
  const [createdNote, setCreatedNote] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set())
  const [sort, setSort] = useState<SortState | null>(null)
  const [usersOpen, setUsersOpen] = useState(true)
  const [activeSwitchId, setSwitchingId] = useState<number | null>(null)
  const [editingUsernameId, setEditingUsernameId] = useState<number | null>(null)
  const [usernameDraft, setUsernameDraft] = useState('')
  const router = useRouter()
  const { user } = useAuth()

  const canManage = user?.capabilities.manage_access ?? false
  const canEditEmployee = user?.capabilities.edit_employee_numbers ?? false
  const canEditWard = canManage || canEditEmployee
  // Ward switching is a municipality-wide view; only a superadmin may
  // grant it, and only a superadmin may simulate another user's session.
  const isSuperadmin = user?.is_superuser ?? false
  const sortedUsers = useMemo(() => sortUsers(users, sort), [users, sort])
  const toggleSort = (header: 'username' | 'ward') =>
    setSort((prev) => nextSortFor(prev, header))
  const sortIcon = (header: 'username' | 'ward') => {
    if (sort?.key !== header) return <ChevronsUpDown size={12} />
    return sort.direction === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />
  }

  useEffect(() => {
    let cancelled = false
    const timer = setTimeout(() => {
      fetchUserAccess(search)
        .then((data) => {
          if (cancelled) return
          setUsers(data)

        })
        .catch((e) => {
          if (cancelled) return
          if ((e as Error).message.includes('Not authenticated')) {
            router.push('/login')
          } else {
            setError('Access denied. You cannot manage user access.')
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false)
        })
    }, search ? SEARCH_DEBOUNCE_MS : 0)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [router, search])

  const toggleExpanded = (userId: number) => {
    if (!expandedIds.has(userId)) {
      // Open just one row at a time so long lists stay scannable.
      setEditingId(null)
      setEditingWardId(null)
    }
    setExpandedIds((prev) => {
      const next = new Set(prev)
      if (next.has(userId)) {
        next.delete(userId)
      } else {
        next.add(userId)
      }
      return next
    })
  }

  const scrollToDraft = (target: UserAccess) => {
    setEditingId(target.id)
    setEmployeeDraft(target.employee_number ?? '')
  }

  const toggle = async (target: UserAccess, field: CapabilityField) => {
    const changes: UserAccessChanges = {}
    changes[field] = !target.capabilities[field]

    setBusyId(target.id)
    setError(null)
    try {
      const updated = await updateUserAccess(target.id, changes)
      setUsers((prev) =>
        prev.map((row) => (row.id === target.id ? updated : row)),
      )
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusyId(null)
    }
  }

  const saveEmployeeNumber = async (target: UserAccess) => {
    setBusyId(target.id)
    setError(null)
    try {
      const updated = await updateUserAccess(target.id, {
        employee_number: employeeDraft.trim().toUpperCase(),
      })
      setUsers((prev) =>
        prev.map((row) => (row.id === target.id ? updated : row)),
      )
      setEditingId(null)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusyId(null)
    }
  }

  const saveGroupCategory = async (target: UserAccess, value: string) => {
    setBusyId(target.id)
    setError(null)
    try {
      const updated = await updateUserAccess(target.id, {
        group_category: value as GroupCategory,
      })
      setUsers((prev) =>
        prev.map((row) => (row.id === target.id ? updated : row)),
      )
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusyId(null)
    }
  }

  const saveUsername = async (target: UserAccess) => {
    const username = usernameDraft.trim()
    if (!username) {
      setError('Username cannot be blank.')
      return
    }
    setBusyId(target.id)
    setError(null)
    try {
      const updated = await updateUserAccess(target.id, { username })
      setUsers((prev) =>
        prev.map((row) => (row.id === target.id ? updated : row)),
      )
      setEditingUsernameId(null)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusyId(null)
    }
  }

  const editWard = (target: UserAccess) => {
    setEditingWardId(target.id)
    setWardDraft(target.ward?.toString() ?? '')
  }

  const saveWardChoice = async (target: UserAccess, ward: number | null) => {
    setBusyId(target.id)
    setError(null)
    try {
      const updated = await updateUserAccess(target.id, { ward })
      setUsers((prev) =>
        prev.map((row) => (row.id === target.id ? updated : row)),
      )
      setEditingWardId(null)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusyId(null)
    }
  }

  const saveWard = async (target: UserAccess) => {
    const rawWard = wardDraft.trim()
    const ward = rawWard ? Number(rawWard) : null
    if (ward !== null && (!Number.isInteger(ward) || ward < 1 || ward > 999)) {
      setError('Ward must be a whole number between 1 and 999.')
      return
    }

    setBusyId(target.id)
    setError(null)
    try {
      const updated = await updateUserAccess(target.id, { ward })
      setUsers((prev) =>
        prev.map((row) => (row.id === target.id ? updated : row)),
      )
      setEditingWardId(null)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusyId(null)
    }
  }

  /** Superadmin support tool: become this user until "Return to admin". */
  const handleSwitchUser = async (target: UserAccess) => {
    setSwitchingId(target.id)
    setError(null)
    try {
      await impersonateUser(target.id)
      // A full reload, not router.push(): every cached provider and page must
      // re-read the session instead of reusing the previous user's identity.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.href = '/dashboard/access'
    } catch (e) {
      setError((e as Error).message)
      setSwitchingId(null)
    }
  }

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault()
    setCreating(true)
    setError(null)
    setCreatedNote(null)
    try {
      const created = await createUser({
        username: newUsername.trim(),
        // All three are optional; send only what was actually filled in so the
        // API does not receive empty strings for unique fields.
        ...(newEmail.trim() ? { email: newEmail.trim() } : {}),
        ...(newEmployeeNumber.trim()
          ? { employee_number: newEmployeeNumber.trim().toUpperCase() }
          : {}),
        ...(newCellNumber.trim()
          ? { cell_number: newCellNumber.trim() }
          : {}),
      })
      const { default_password: defaultPassword, ...createdUser } = created
      setUsers((prev) =>
        [...prev, createdUser].sort((a, b) =>
          a.username.localeCompare(b.username),
        ),
      )
      setCreatedNote(
        `User ${createdUser.username} created. Default password: ${defaultPassword}`,
      )
      setNewUsername('')
      setNewEmail('')
      setNewEmployeeNumber('')
      setNewCellNumber('')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setCreating(false)
    }
  }

  const capabilityButton = (target: UserAccess, field: CapabilityField) => {
    const allowed = target.capabilities[field]
    return (
      <Button
        key={field}
        variant={allowed ? 'default' : 'outline'}
        size="sm"
        disabled={
          (field === 'switch_wards' && !isSuperadmin) ||
          (target.is_superuser && !SUPERUSER_EDITABLE_CAPABILITIES.has(field)) ||
          currentBusId === target.id ||
          (target.id === user?.id && field === 'manage_access')
        }
        onClick={() => toggle(target, field)}
      >
        {CAPABILITY_LABELS[field]}: {allowed ? 'allowed' : 'denied'}
      </Button>
    )
  }

  if (loading) {
    return (
      <div className="p-6 space-y-4">
        <div className="h-8 bg-muted animate-pulse rounded w-48" />
        <div className="h-40 bg-muted animate-pulse rounded-lg" />
      </div>
    )
  }

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Access Control</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Access managers can grant capabilities. Assign a ward before
          enabling ward-based features.
        </p>
      </div>

      {error && (
        <div className="p-3 bg-destructive/10 text-destructive text-sm rounded">
          {error}
        </div>
      )}
      {createdNote && (
        <div className="p-3 bg-green-600/10 text-green-700 text-sm rounded">
          {createdNote}
        </div>
      )}

      <Card>
        <CardHeader>
          <button
            type="button"
            className="flex items-center gap-2 text-left"
            aria-expanded={usersOpen}
            onClick={() => setUsersOpen((prev) => !prev)}
          >
            {usersOpen
              ? <ChevronDown size={16} className="shrink-0" />
              : <ChevronRight size={16} className="shrink-0" />}
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck size={18} /> Users
              <span className="text-sm font-normal text-muted-foreground">
                {users.length} {users.length === 1 ? 'user' : 'users'}
              </span>
            </CardTitle>
          </button>
        </CardHeader>
        {usersOpen && (
        <CardContent>
          <div className="relative pb-3">
            <Search
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, username, email, employee or cell number"
              aria-label="Search users"
              className="pl-9"
            />
            {search && (
              <Button
                variant="ghost"
                size="sm"
                className="absolute right-1 top-1/2 -translate-y-1/2"
                onClick={() => setSearch('')}
                aria-label="Clear search"
              >
                <X size={14} />
              </Button>
            )}
          </div>
          <div className="flex items-center gap-3 pb-2 text-xs font-medium text-muted-foreground border-b">
            <span className="min-w-8 pl-2">Photo</span>
            <span className="flex-1">
              <button
                type="button"
                className="inline-flex items-center gap-1 hover:text-foreground"
                aria-label={sortAriaLabel(sort, 'username')}
                title={sortAriaLabel(sort, 'username')}
                onClick={() => toggleSort('username')}
              >
                User {sortIcon('username')}
              </button>
            </span>
            <span className="min-w-36">Representation</span>
            <span className="min-w-36">Group</span>
            <span className="min-w-28">
              <button
                type="button"
                className="inline-flex items-center gap-1 hover:text-foreground"
                aria-label={sortAriaLabel(sort, 'ward')}
                title={sortAriaLabel(sort, 'ward')}
                onClick={() => toggleSort('ward')}
              >
                Ward {sortIcon('ward')}
              </button>
            </span>
            <span className="min-w-44">Password</span>
          </div>
          <ul>
            {sortedUsers.map((row, index) => {
              const isExpanded = expandedIds.has(row.id)
              const wardCouncillor = isWardCouncillor(row)
              return (
              <li
                key={row.id}
                className={`py-2 px-1 rounded ${index % 2 === 1 ? 'bg-muted/50' : ''}`}
              >
                <div className="flex items-center gap-3">
                  <Avatar className="h-8 w-8 shrink-0">
                    {row.avatar && <AvatarImage src={row.avatar} alt={row.username} />}
                    <AvatarFallback className="text-xs">
                      {initialOf(row.username)}
                    </AvatarFallback>
                  </Avatar>
                  <button
                    type="button"
                    className="flex flex-1 flex-wrap items-center gap-2 min-w-0 text-left"
                    aria-expanded={isExpanded}
                    onClick={() => toggleExpanded(row.id)}
                  >
                    {isExpanded ? (
                      <ChevronDown size={16} className="shrink-0" />
                    ) : (
                      <ChevronRight size={16} className="shrink-0" />
                    )}
                    <Users size={16} className="shrink-0" />
                    <span className="font-medium truncate">{row.username}</span>
                    {(row.first_name || row.last_name) && (
                      <span className="whitespace-nowrap text-xs text-muted-foreground">
                        {surnameWithInitials(row)}
                      </span>
                    )}
                    {row.is_superuser && (
                      <Badge variant="secondary">superadmin</Badge>
                    )}
                  </button>

                  {canManage && (
                    editingUsernameId === row.id ? (
                      <span className="flex items-center gap-1">
                        <Input
                          value={usernameDraft}
                          onChange={(e) => setUsernameDraft(e.target.value)}
                          aria-label="New username"
                          className="h-7 w-32"
                          maxLength={150}
                          disabled={currentBusId === row.id}
                        />
                        <Button
                          size="sm"
                          className="h-7"
                          disabled={currentBusId === row.id}
                          onClick={() => saveUsername(row)}
                        >
                          <Check size={13} />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7"
                          onClick={() => setEditingUsernameId(null)}
                        >
                          <X size={13} />
                        </Button>
                      </span>
                    ) : (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs"
                        aria-label={`Rename ${row.username}`}
                        onClick={() => {
                          setEditingUsernameId(row.id)
                          setUsernameDraft(row.username)
                        }}
                      >
                        <PencilLine size={12} />
                      </Button>
                    )
                  )}

                  <span
                    className={`min-w-36 text-sm ${wardCouncillor ? 'font-medium' : 'text-muted-foreground'}`}
                  >
                    {REPRESENTATION_LABELS[row.representation]}
                  </span>
                  <span className="min-w-36">
                    {canManage ? (
                      <select
                        aria-label={`Group category for ${row.username}`}
                        value={row.group_category}
                        disabled={currentBusId === row.id}
                        onChange={(e) => void saveGroupCategory(row, e.target.value)}
                        className="h-8 w-36 rounded-md border border-foreground/30 bg-background px-2 text-sm"
                      >
                        {(Object.keys(GROUP_CATEGORY_LABELS) as GroupCategory[]).map(
                          (key) => (
                            <option key={key} value={key}>
                              {GROUP_CATEGORY_LABELS[key]}
                            </option>
                          ),
                        )}
                      </select>
                    ) : (
                      <span className="text-sm text-muted-foreground">
                        {GROUP_CATEGORY_LABELS[row.group_category]}
                      </span>
                    )}
                  </span>
                  <span
                    className={`min-w-28 text-sm ${wardCouncillor ? 'font-medium' : 'text-muted-foreground'}`}
                  >
                    {wardSummary(row)}
                  </span>
                  <span className="min-w-44 flex items-center gap-2">
                    {row.must_change_password && (
                      <Badge className="bg-destructive text-white">
                        password change pending
                      </Badge>
                    )}
                    {isSuperadmin && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="gap-1"
                        disabled={
                          activeSwitchId !== null ||
                          row.is_superuser ||
                          row.id === user?.id
                        }
                        title={
                          row.is_superuser
                            ? 'Admins cannot switch into another superadmin'
                            : `Sign in as ${row.username}`
                        }
                        onClick={() => handleSwitchUser(row)}
                      >
                        <UserCog size={14} />
                        {activeSwitchId === row.id ? 'Switching…' : 'Switch'}
                      </Button>
                    )}
                  </span>
                </div>

                {canEditEmployee && editingId !== row.id && (
                  <div className="flex items-center gap-2 text-xs text-muted-foreground pl-8">
                    <span>{employeeSummary(row)}</span>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={currentBusId === row.id}
                      onClick={() => scrollToDraft(row)}
                    >
                      <PencilLine size={14} /> Edit
                    </Button>
                  </div>
                )}

                {isExpanded && (
                <div className="space-y-2 pt-2 pl-8">
                {canEditWard && (
                  editingWardId === row.id ? (
                    <div className="flex items-center gap-2">
                      <select
                        aria-label="Ward number"
                        value={wardDraft}
                        disabled={currentBusId === row.id}
                        onChange={(e) => {
                          setWardDraft(e.target.value)
                          void saveWardChoice(
                            row, e.target.value ? Number(e.target.value) : null,
                          )
                        }}
                        className="h-9 rounded-md border border-foreground/40 bg-background px-3 py-1 text-sm"
                      >
                        <option value="">No ward</option>
                        {WARDS.map((ward) => (
                          <option key={ward} value={ward}>
                            Ward {ward}
                          </option>
                        ))}
                      </select>
                      <Button
                        size="sm"
                        disabled={currentBusId === row.id}
                        onClick={() => saveWard(row)}
                      >
                        Save ward
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={currentBusId === row.id}
                        onClick={() => setEditingWardId(null)}
                      >
                        <X size={14} />
                      </Button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 text-sm">
                      <span className="text-muted-foreground">
                        {row.ward == null ? 'No ward assigned' : `Ward ${row.ward}`}
                      </span>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={currentBusId === row.id}
                        onClick={() => editWard(row)}
                      >
                        <PencilLine size={14} /> Edit ward
                      </Button>
                    </div>
                  )
                )}

                {canEditEmployee && editingId === row.id && (
                  <div className="flex items-center gap-2">
                    <Input
                      value={employeeDraft}
                      onChange={(e) => setEmployeeDraft(e.target.value)}
                      placeholder="S123456"
                      maxLength={7}
                      disabled={currentBusId === row.id}
                    />
                    <Button
                      size="sm"
                      disabled={currentBusId === row.id}
                      onClick={() => saveEmployeeNumber(row)}
                    >
                      Save
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setEditingId(null)}
                    >
                      <X size={14} />
                    </Button>
                  </div>
                )}

                {canManage && (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      {CAPABILITY_FIELDS.map((field) =>
                        capabilityButton(row, field),
                      )}
                    </div>
                    {row.is_superuser && (
                      <p className="text-xs text-muted-foreground">
                        Superadmins always keep other admin capabilities.
                        Complaints and service-request access can be changed
                        here.
                      </p>
                    )}
                    <p className="text-xs text-muted-foreground">
                      {row.ward == null
                        ? 'Assign a ward to unlock CCMS complaints and service requests for that ward.'
                        : `This user sees CCMS complaints and service requests for ward ${row.ward} only.`}
                    </p>
                  </>
                )}
                </div>
                )}
              </li>
              )
            })}
            {users.length === 0 && (
              <li className="py-6 text-center text-sm text-muted-foreground">
                {search.trim()
                  ? `No users match “${search.trim()}”.`
                  : 'No users found.'}
              </li>
            )}
          </ul>
        </CardContent>
        )}
      </Card>

      {canManage && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <UserPlus size={18} /> Create user
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateUser} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder="Username"
                  minLength={3}
                  maxLength={150}
                  required
                  disabled={creating}
                />
                <Input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="Email (optional)"
                  disabled={creating}
                />
                <Input
                  value={newEmployeeNumber}
                  onChange={(e) => setNewEmployeeNumber(e.target.value)}
                  placeholder="Employee number (optional, S123456)"
                  maxLength={7}
                  disabled={creating}
                />
                <Input
                  value={newCellNumber}
                  onChange={(e) => setNewCellNumber(e.target.value)}
                  placeholder="Cell number (optional, 0821234567)"
                  maxLength={10}
                  inputMode="numeric"
                  disabled={creating}
                />
              </div>
              <Button type="submit" disabled={creating}>
                <UserPlus size={16} />
                {creating ? 'Creating...' : 'Create user'}
              </Button>
            </form>
            <p className="text-xs text-muted-foreground mt-3">
              The default password is shown after creation. New users must
              change it on first login.
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
