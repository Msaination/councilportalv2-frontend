/**
 * Access page — superadmin manages users, capabilities, and employee numbers.
 * URL: /dashboard/access
 */

'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  createUser,
  DEFAULT_NEW_USER_PASSWORD,
  fetchUserAccess,
  updateUserAccess,
  type Capabilities,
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
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
  PencilLine,
  Search,
  ShieldCheck,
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
}

const CAPABILITY_FIELDS = Object.keys(CAPABILITY_LABELS) as CapabilityField[]
const SUPERUSER_EDITABLE_CAPABILITIES = new Set<CapabilityField>([
  'view_complaints',
  'escalate_complaints',
  'use_service_requests',
])
const SEARCH_DEBOUNCE_MS = 300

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
  const [busyId, setBusyId] = useState<number | null>(null)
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
  const [usersOpen, setUsersOpen] = useState(false)
  const router = useRouter()
  const { user } = useAuth()

  const canManage = user?.capabilities.manage_access ?? false
  const canEditEmployee = user?.capabilities.edit_employee_numbers ?? false
  const canEditWard = canManage || canEditEmployee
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

  const editWard = (target: UserAccess) => {
    setEditingWardId(target.id)
    setWardDraft(target.ward?.toString() ?? '')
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
      setUsers((prev) =>
        [...prev, created].sort((a, b) => a.username.localeCompare(b.username)),
      )
      setCreatedNote(
        `User ${created.username} created. Default password: ${DEFAULT_NEW_USER_PASSWORD}`,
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
          (target.is_superuser && !SUPERUSER_EDITABLE_CAPABILITIES.has(field)) ||
          busyId === target.id ||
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
                    {row.is_superuser && (
                      <Badge variant="secondary">superadmin</Badge>
                    )}
                  </button>

                  <span
                    className={`min-w-36 text-sm ${wardCouncillor ? 'font-medium' : 'text-muted-foreground'}`}
                  >
                    {REPRESENTATION_LABELS[row.representation]}
                  </span>
                  <span
                    className={`min-w-28 text-sm ${wardCouncillor ? 'font-medium' : 'text-muted-foreground'}`}
                  >
                    {wardSummary(row)}
                  </span>
                  <span className="min-w-44">
                    {row.must_change_password && (
                      <Badge className="bg-destructive text-white">
                        password change pending
                      </Badge>
                    )}
                  </span>
                </div>

                {canEditEmployee && editingId !== row.id && (
                  <div className="flex items-center gap-2 text-xs text-muted-foreground pl-8">
                    <span>{employeeSummary(row)}</span>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busyId === row.id}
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
                      <Input
                        type="number"
                        min={1}
                        max={999}
                        value={wardDraft}
                        onChange={(e) => setWardDraft(e.target.value)}
                        placeholder="Ward (1-999; blank to clear)"
                        aria-label="Ward number"
                        disabled={busyId === row.id}
                      />
                      <Button
                        size="sm"
                        disabled={busyId === row.id}
                        onClick={() => saveWard(row)}
                      >
                        Save ward
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={busyId === row.id}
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
                        disabled={busyId === row.id}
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
                      disabled={busyId === row.id}
                    />
                    <Button
                      size="sm"
                      disabled={busyId === row.id}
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
                    {row.ward == null && (
                      <p className="text-xs text-muted-foreground">
                        Complaints, Escalate complaints, and Service requests
                        require a ward to work.
                      </p>
                    )}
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
              New users receive the default password{' '}
              <code className="font-mono">{DEFAULT_NEW_USER_PASSWORD}</code> and
              must change it on first login.
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
