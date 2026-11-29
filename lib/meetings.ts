import type { Meeting } from '@/lib/api'

/** Local YYYY-MM-DD key for a date. */
export function isoDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

/** Where the meeting's time links to: resource, category, or details. */
export function meetingHref(meeting: Meeting): string {
  if (meeting.file) {
    return `/dashboard/assets/${meeting.file}`
  }
  if (meeting.category_slug) {
    return `/dashboard/collections/${meeting.category_slug}`
  }
  return `/dashboard/calendar/meetings/${meeting.id}`
}

export function meetingLinkLabel(meeting: Meeting): string {
  if (meeting.file_title) return meeting.file_title
  if (meeting.category_title) return meeting.category_title
  return 'Meeting details'
}

/**
 * Primary call-to-action for a day-card: where the meeting sends you, and
 * what to label the button.
 *
 * The meeting's collection is the destination when it has one — that is the
 * folder holding the meeting's records, not a single document inside it.
 * Falling back to the first attachment would open one file and hide the rest.
 */
export function meetingAction(meeting: Meeting): { href: string; label: string } {
  if (meeting.category_slug) {
    return {
      href: `/dashboard/collections/${meeting.category_slug}`,
      label: `Open ${meeting.category_title ?? 'collection'}`,
    }
  }

  const attachments = meeting.attachments?.length ?? 0
  if (attachments === 1) {
    return {
      href: `/dashboard/assets/${meeting.attachments[0].id}`,
      label: 'Open document',
    }
  }
  if (attachments > 1 || meeting.file) {
    return {
      href: `/dashboard/calendar/meetings/${meeting.id}`,
      label: attachments > 1 ? `Open ${attachments} documents` : 'Open document',
    }
  }
  return { href: `/dashboard/calendar/meetings/${meeting.id}`, label: 'Meeting details' }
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
