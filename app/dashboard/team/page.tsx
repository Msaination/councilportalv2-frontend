/**
 * Team page — create teams, switch the active workspace, manage members.
 * URL: /dashboard/team
 */

'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  checkJwtAuth,
  fetchTeam,
  fetchTeams,
  createTeam,
  switchTeam,
  addTeamMember,
  removeTeamMember,
  isAdmin,
  type Team,
} from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ArrowDown, ArrowUp, Check, ChevronsUpDown, Mail, Plus, UserPlus, Users, X } from 'lucide-react'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import type { TeamMember } from '@/lib/api'

type MemberSortColumn = 'surname' | 'ward'

interface MemberSort {
  column: MemberSortColumn
  direction: 'asc' | 'desc'
}

function nextMemberSort(
  sort: MemberSort | null, column: MemberSortColumn,
): MemberSort | null {
  if (!sort || sort.column !== column) return { column, direction: 'asc' }
  return sort.direction === 'asc' ? { column, direction: 'desc' } : null
}

function sortAriaLabel(sort: MemberSort | null, column: MemberSortColumn): string {
  const name = column === 'surname' ? 'surname' : 'ward'
  if (!sort || sort.column !== column) return `Sort by ${name}`
  return `Sort by ${name}, ${sort.direction === 'asc' ? 'ascending' : 'descending'}`
}

/** Councillors without a ward stay last in either direction. */
function sortMembers(members: TeamMember[], sort: MemberSort | null): TeamMember[] {
  if (!sort) return members
  const direction = sort.direction === 'asc' ? 1 : -1
  return [...members].sort((a, b) => {
    if (sort.column === 'ward') {
      if (a.ward == null || b.ward == null) {
        if (a.ward == null && b.ward == null) return a.display_name.localeCompare(b.display_name)
        return a.ward == null ? 1 : -1
      }
      return direction * (a.ward - b.ward)
    }
    return direction * a.display_name.localeCompare(b.display_name)
  })
}

function SortHeader({
  label, column, sort, onToggle,
}: {
  label: string
  column: MemberSortColumn
  sort: MemberSort | null
  onToggle: (next: MemberSort | null) => void
}) {
  const active = sort?.column === column
  return (
    <button
      type="button"
      className="inline-flex items-center gap-1 uppercase tracking-wide hover:text-foreground"
      aria-label={sortAriaLabel(sort, column)}
      title={sortAriaLabel(sort, column)}
      onClick={() => onToggle(nextMemberSort(sort, column))}
    >
      {label}
      {!active && <ChevronsUpDown size={12} />}
      {active && sort?.direction === 'asc' && <ArrowUp size={12} />}
      {active && sort?.direction === 'desc' && <ArrowDown size={12} />}
    </button>
  )
}

export default function TeamPage() {
  const [teams, setTeams] = useState<Team[]>([])
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null)
  const [activeSlug, setActiveSlug] = useState<string | null>(null)
  const [currentUserId, setCurrentUserId] = useState<number | null>(null)
  const [admin, setAdmin] = useState(false)
  const [teamManager, setTeamManager] = useState(false)
  const [newTeamName, setNewTeamName] = useState('')
  const [newTeamParent, setNewTeamParent] = useState<string>('')
  const [newMember, setNewMember] = useState('')
  // Member whose photo is shown enlarged; null closes the lightbox.
  const [photoMember, setPhotoMember] = useState<TeamMember | null>(null)
  const [memberSort, setMemberSort] = useState<MemberSort | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const router = useRouter()

  useEffect(() => {
    let cancelled = false
    Promise.all([fetchTeams(), checkJwtAuth()])
      .then(([teamList, user]) => {
        if (cancelled) return
        setTeams(teamList)
        setCurrentUserId(user?.id ?? null)
        setAdmin(isAdmin(user) || Boolean(user?.capabilities.manage_teams))
        setTeamManager(Boolean(user?.capabilities.manage_teams))
        setActiveSlug(user?.active_team?.slug ?? null)
        setSelectedSlug(user?.active_team?.slug ?? teamList[0]?.slug ?? null)
      })
      .catch((e) => {
        if (cancelled) return
        if ((e as Error).message.includes('Not authenticated')) {
          router.push('/login')
        } else {
          setError((e as Error).message)
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [router])

  const selectedTeam = teams.find((team) => team.slug === selectedSlug) ?? null
  const canManage = Boolean(selectedTeam?.can_manage) || teamManager

  const reloadTeam = async (slug: string) => {
    const updated = await fetchTeam(slug)
    setTeams((prev) => prev.map((team) => (team.slug === slug ? updated : team)))
  }

  const runAction = async (action: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const handleCreateTeam = () =>
    runAction(async () => {
      const name = newTeamName.trim()
      if (!name) return
      const parent = newTeamParent
        ? teams.find((team) => team.slug === newTeamParent)?.id ?? null
        : null
      const team = await createTeam(name, parent)
      setTeams(await fetchTeams())
      setSelectedSlug(team.slug)
      setNewTeamName('')
      setNewTeamParent('')
    })

  const handleSwitch = (slug: string) =>
    runAction(async () => {
      await switchTeam(slug)
      setActiveSlug(slug)
    })

  const handleAddMember = () =>
    runAction(async () => {
      const username = newMember.trim()
      if (!username || !selectedTeam) return
      await addTeamMember(selectedTeam.slug, username)
      await reloadTeam(selectedTeam.slug)
      setNewMember('')
    })

  const sortedMembers = useMemo(
    () => sortMembers(selectedTeam?.members ?? [], memberSort),
    [selectedTeam, memberSort],
  )

  const handleRemoveMember = (userId: number) =>
    runAction(async () => {
      if (!selectedTeam) return
      await removeTeamMember(selectedTeam.slug, userId)
      await reloadTeam(selectedTeam.slug)
    })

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
        <h1 className="text-2xl font-bold">Committee</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Committees keep each committee&apos;s resource categories and files isolated.
        </p>
      </div>

      {error && (
        <div className="p-3 bg-destructive/10 text-destructive text-sm rounded">
          {error}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Users size={18} /> Your committees
          </CardTitle>
        </CardHeader>
        <CardContent>
          {teams.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4">
              {admin
                ? 'No committees yet. Create one below.'
                : 'You are not a member of any committee yet.'}
            </p>
          ) : (
            <ul className="divide-y">
              {teams.map((team) => (
                <li
                  key={team.slug}
                  className="py-3 flex items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedSlug(team.slug)}
                    className="text-left"
                  >
                    <span className="font-medium hover:underline">
                      {team.name}
                    </span>
                    {activeSlug === team.slug && (
                      <Badge className="ml-2" variant="default">Active</Badge>
                    )}
                    <p className="text-xs text-muted-foreground mt-1">
                      {team.parent_name && `${team.parent_name} · `}
                      {team.member_count} member{team.member_count === 1 ? '' : 's'}
                      {team.children.length > 0 &&
                        ` · ${team.children.length} sub-committee${team.children.length === 1 ? '' : 's'}`}
                      {team.role ? ` • you are ${team.role}` : ''}
                    </p>
                  </button>
                  {activeSlug === team.slug ? (
                    <span className="flex items-center gap-1 text-sm text-muted-foreground">
                      <Check size={14} /> Current
                    </span>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      onClick={() => handleSwitch(team.slug)}
                    >
                      Switch
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}

          {admin && (
            <div className="mt-4 space-y-2">
              <div className="flex gap-2">
                <Input
                  value={newTeamName}
                  onChange={(e) => setNewTeamName(e.target.value)}
                  placeholder="New committee name"
                  disabled={busy}
                />
                <Button
                  onClick={handleCreateTeam}
                  disabled={busy || !newTeamName.trim()}
                >
                  <Plus size={16} /> Create committee
                </Button>
              </div>
              {/* A committee with no parent is top level; the rest report
                  into an existing committee. */}
              <select
                value={newTeamParent}
                onChange={(e) => setNewTeamParent(e.target.value)}
                disabled={busy}
                aria-label="Parent committee"
                className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm"
              >
                <option value="">No parent (top-level committee)</option>
                {teams.map((team) => (
                  <option key={team.slug} value={team.slug}>
                    Under {team.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </CardContent>
      </Card>

      {selectedTeam && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Members of {selectedTeam.name}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="py-2 pr-3 font-medium">Photo</th>
                    <th className="py-2 pr-3 font-medium">
                      <SortHeader
                        label="Surname, initials"
                        column="surname"
                        sort={memberSort}
                        onToggle={setMemberSort}
                      />
                    </th>
                    <th className="py-2 pr-3 font-medium">Party</th>
                    <th className="py-2 pr-3 font-medium">Capacity</th>
                    <th className="py-2 pr-3 font-medium">
                      <SortHeader
                        label="Ward"
                        column="ward"
                        sort={memberSort}
                        onToggle={setMemberSort}
                      />
                    </th>
                    <th className="py-2 pr-3 font-medium">Cell number</th>
                    <th className="py-2 pr-3 font-medium">Email</th>
                    <th className="py-2 pr-3 font-medium">Role</th>
                    {canManage && (
                      <th className="py-2 text-right font-medium">Actions</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {sortedMembers.map((member) => (
                    <tr key={member.user_id} className="border-b last:border-0">
                      <td className="py-2 pr-3">
                        <button
                          type="button"
                          className="block rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          onClick={() => setPhotoMember(member)}
                          disabled={!member.avatar}
                          aria-label={
                            member.avatar
                              ? `Show ${member.display_name}'s photo`
                              : `${member.display_name} has no photo`
                          }
                          title={member.avatar ? 'Click to enlarge' : 'No photo'}
                        >
                          <Avatar className="h-9 w-9">
                            {member.avatar && (
                              <AvatarImage src={member.avatar} alt={member.display_name} />
                            )}
                            <AvatarFallback className="text-xs">
                              {member.initials || '?'}
                            </AvatarFallback>
                          </Avatar>
                        </button>
                      </td>
                      <td className="py-2 pr-3 font-medium">
                        {member.display_name}
                      </td>
                      <td className="py-2 pr-3">
                        {member.party_abbreviation ? (
                          <abbr
                            title={member.party}
                            className="cursor-help no-underline"
                          >
                            {member.party_abbreviation}
                          </abbr>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="py-2 pr-3">
                        {member.capacity || (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="py-2 pr-3">
                        {member.ward ?? (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="py-2 pr-3 tabular-nums">
                        {member.cell_number || (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="py-2 pr-3">
                        {member.email ? (
                          <a
                            href={`mailto:${member.email}`}
                            className="inline-flex items-center gap-1 text-primary hover:underline"
                          >
                            <Mail size={12} /> {member.email}
                          </a>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="py-2 pr-3">
                        <Badge variant="secondary">{member.role}</Badge>
                      </td>
                      {canManage && (
                        <td className="py-2 text-right">
                          {member.user_id !== currentUserId && (
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={busy}
                              onClick={() => handleRemoveMember(member.user_id)}
                            >
                              <X size={14} /> Remove
                            </Button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {canManage && (
              <div className="flex gap-2 mt-4">
                <Input
                  value={newMember}
                  onChange={(e) => setNewMember(e.target.value)}
                  placeholder="Username to add"
                  disabled={busy}
                />
                <Button onClick={handleAddMember} disabled={busy || !newMember.trim()}>
                  <UserPlus size={16} /> Add member
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {photoMember?.avatar && (
        <button
          type="button"
          className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-black/80 p-6 cursor-zoom-out"
          onClick={() => setPhotoMember(null)}
          aria-label="Close photo"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- arbitrary avatar sizes */}
          <img
            src={photoMember.avatar}
            alt={photoMember.display_name}
            className="max-h-[80vh] max-w-full rounded-lg bg-white object-contain shadow-2xl"
          />
          <p className="text-sm font-medium text-white">
            {photoMember.display_name}
            {photoMember.ward ? ` · Ward ${photoMember.ward}` : ''}
          </p>
        </button>
      )}
    </div>
  )
}
