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
 * Compact call-to-action label and target for a day-card button.
 *
 * `meetingLinkLabel` returns the raw document title, which is fine inside a
 * list row but makes a 60-character button. Once a meeting holds several
 * documents the honest action is also the details page, which lists them all
 * rather than silently opening the oldest one.
 */
export function meetingAction(meeting: Meeting): { href: string; label: string } {
  const attachments = meeting.attachments?.length ?? 0

  if (attachments > 1) {
    return {
      href: `/dashboard/calendar/meetings/${meeting.id}`,
      label: `Open ${attachments} documents`,
    }
  }
  if (attachments === 1) {
    return { href: `/dashboard/assets/${meeting.attachments[0].id}`, label: 'Open document' }
  }
  if (meeting.file) {
    return { href: `/dashboard/assets/${meeting.file}`, label: 'Open document' }
  }
  if (meeting.category_slug) {
    return {
      href: `/dashboard/collections/${meeting.category_slug}`,
      label: `Open ${meeting.category_title ?? 'collection'}`,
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
