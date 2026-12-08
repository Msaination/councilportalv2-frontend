import type { Meeting } from '@/lib/api'

/** Local YYYY-MM-DD key for a date. */
export function isoDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

/**
 * Primary call-to-action for a meeting, or null when the caller has nothing
 * they are allowed to open.
 *
 * Archived meetings point at their sealed per-meeting folder: that is where
 * the agenda, minutes and annexures moved after the 24-hour staging window.
 * Upcoming meetings point at their active committee folder.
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

  if (meeting.folder_slug && meeting.can_open_folder) {
    return {
      href: `/dashboard/collections/${meeting.folder_slug}`,
      label: `Open ${meeting.folder_title ?? 'folder'}`,
    }
  }

  if (meeting.category_slug) {
    // The folder is the meeting's records. If it is closed to the caller the
    // meeting advertises nothing, even when a stray attachment happens to
    // live in a folder they can open.
    if (!meeting.can_open_folder) {
      return null
    }
    return {
      href: `/dashboard/collections/${meeting.category_slug}`,
      label: `Open ${meeting.category_title ?? 'collection'}`,
    }
  }

  const attachments = meeting.attachments ?? []
  if (attachments.length === 1) {
    return { href: `/dashboard/assets/${attachments[0].id}`, label: 'Open document' }
  }
  if (attachments.length > 1) {
    return {
      href: `/dashboard/calendar/meetings/${meeting.id}`,
      label: `Open ${attachments.length} documents`,
    }
  }
  return null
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
    hour: '2-digit', minute: '2-digit',
  })
}

export function formatMeetingDay(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  })
}
