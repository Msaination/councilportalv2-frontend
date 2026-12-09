/**
 * Access page — superadmin manages users, capabilities, and employee numbers.
 * URL: /dashboard/access
 */

'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  createUser,
  DEFAULT_NEW_USER_PASSWORD,
  fetchUserAccess,
  updateUserAccess,
  type Capabilities,
  type UserAccess,
  type UserAccessChanges,
} from '@/lib/api'
import { useAuth } from '@/components/auth-provider'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { PencilLine, ShieldCheck, UserPlus, Users, X } from 'lucide-react'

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
  const router = useRouter()
  const { user } = useAuth()

  const canManage = user?.capabilities.manage_access ?? false
  const canEditEmployee = user?.capabilities.edit_employee_numbers ?? false
  const canEditWard = canManage || canEditEmployee

  useEffect(() => {
    let cancelled = false
    fetchUserAccess()
      .then((data) => {
        if (!cancelled) setUsers(data)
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
    return () => { cancelled = true }
  }, [router])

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
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck size={18} /> Users
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="divide-y">
            {users.map((row) => (
              <li key={row.id} className="py-4 space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <Users size={16} className="shrink-0" />
                    <span className="font-medium truncate">{row.username}</span>
                    {row.is_superuser && (
                      <Badge variant="secondary">superadmin</Badge>
                    )}
                    {row.must_change_password && (
                      <Badge variant="outline">password change pending</Badge>
                    )}
                  </div>

                  {canEditEmployee && editingId !== row.id && (
                    <div className="flex items-center gap-2 text-sm shrink-0">
                      <span className="text-muted-foreground">
                        {row.employee_number || 'No employee number'}
                        {' · '}
                        {row.cell_number || 'No cell number'}
                      </span>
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
                </div>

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
              </li>
            ))}
          </ul>
        </CardContent>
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
