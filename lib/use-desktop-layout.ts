/**
 * Shared layout breakpoint for the dashboard shell.
 *
 * Tablets in portrait (including iPad Pro 12.9" at 1024px) stay in the
 * compact, off-canvas layout. A device counts as desktop only when it is
 * landscape and at least 1024px wide, or when the window is wide enough that
 * orientation no longer matters.
 */

'use client'

import { useEffect, useState } from 'react'

export const DESKTOP_LAYOUT_QUERY =
  '(min-width: 1024px) and (orientation: landscape), (min-width: 1181px)'

export function useDesktopLayout(): boolean {
  const [isDesktop, setIsDesktop] = useState(false)

  useEffect(() => {
    const query = window.matchMedia(DESKTOP_LAYOUT_QUERY)
    const sync = () => setIsDesktop(query.matches)
    sync()
    query.addEventListener('change', sync)
    return () => query.removeEventListener('change', sync)
  }, [])

  return isDesktop
}
