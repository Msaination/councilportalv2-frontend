import type { Meeting } from '@/lib/api'

const MEETING_TIME_ZONE = 'Africa/Johannesburg'

/** Local YYYY-MM-DD key for a date. */
export function isoDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

/**
 * Primary call-to-action for a meeting, or null when it has no related folder
 * the caller is allowed to open.
 *
 * Archived meetings point at their sealed per-meeting folder: that is where
 * the agenda, minutes and annexures moved after the 24-hour staging window.
 * Upcoming meetings point at their active committee folder when it is
 * explicitly assigned or holds visible meeting records.
 *
 * Meeting visibility and document visibility are separate: a councillor may
 * see that ETHICS met on a date without being able to read its agenda. The
 * API already withholds the titles and sets `can_open_folder`, so this only
 * has to decline to render a button rather than guess.
 */
export function meetingAction(
  meeting: Meeting,
): { href: string; label: string } | null {
  if (meeting.archived_at && meeting.archive_slug) {
    return {
      href: `/dashboard/collections/${meeting.archive_slug}`,
      label: 'Open archive',
    }
  }

  // `folder_slug` can refer to an automatically selected staging folder.
  // It's related to the meeting when explicitly assigned or holding records.
  const hasRelatedFolder = Boolean(
    meeting.category_slug || (meeting.folder_slug && meeting.attachments?.length),
  )
  if (!hasRelatedFolder || !meeting.can_open_folder) return null

  const folderSlug = meeting.folder_slug ?? meeting.category_slug
  return {
    href: `/dashboard/collections/${folderSlug}`,
    label: `Open ${meeting.folder_title ?? meeting.category_title ?? 'folder'}`,
  }
}

/**
 * True when the meeting has a folder the caller may not open. Meetings with no
 * folder and no documents are not "restricted" — they simply have nothing.
 */
export function hasRestrictedRecords(meeting: Meeting): boolean {
  return Boolean(meeting.category_slug) && !meeting.can_open_folder
}

export function formatMeetingTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], {
    hour: '2-digit', minute: '2-digit', timeZone: MEETING_TIME_ZONE,
  })
}

export function formatMeetingDay(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
    timeZone: MEETING_TIME_ZONE,
  })
}
