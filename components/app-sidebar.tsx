/**
 * AppSidebar — collapsible navigation for the ECoP dashboard.
 * Uses shadcn/ui + Radix UI primitives.
 */

'use client'

import Link from 'next/link'
import Image from 'next/image'
import { usePathname } from 'next/navigation'
import {
  LayoutDashboard,
  CalendarDays,
  Folder,
  Inbox,
  BookOpen,
  Archive,
  Share2,
  BarChart3,
  Users,
  Settings,
  ShieldCheck,
  Wrench,
  ChevronLeft,
  type LucideIcon,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/components/auth-provider'
import type { PortalFeature } from '@/lib/api'
import { useDesktopLayout } from '@/lib/use-desktop-layout'

interface NavItem {
  label: string
  /** Second line, for an entry that names a system rather than a place. */
  description?: string
  icon: LucideIcon
  href: string
  /** Module switch + user entitlement, resolved by /api/auth/me. */
  feature?: PortalFeature
  /** Soft orange marks a surface fed by another system. */
  accent?: 'orange'
}

const navSections: NavItem[][] = [
  [
    { label: 'Dashboard', icon: LayoutDashboard, href: '/dashboard' },
    {
      label: 'Calendar', icon: CalendarDays, href: '/dashboard/calendar',
      feature: 'calendar',
    },
    {
      label: 'Resources', icon: Folder, href: '/dashboard/collections',
      feature: 'resources',
    },
    {
      label: 'Library', icon: BookOpen, href: '/dashboard/categories/libray',
      feature: 'resources',
    },
    {
      label: 'Committees', icon: Users, href: '/dashboard/team',
      feature: 'committees',
    },
    {
      // The archive root/year folders are navigable to authenticated users;
      // individual meeting folders enforce their own access rules.
      label: 'Archives', icon: Archive,
      href: '/dashboard/collections/meeting-archive',
    },
  ],
  [
    {
      label: 'CCMS',
      description: 'Complaints Management',
      icon: Inbox,
      href: '/dashboard/complaints',
      feature: 'complaints',
      accent: 'orange',
    },
    // Ordinary member access (§6.5) — every ward councillor sees their own.
    // Named after the source system so the page reads as an integration, not
    // as a second inbox that happens to live here.
    {
      label: 'Service Requests',
      description: 'Councillor service requests',
      icon: Wrench,
      href: '/dashboard/service-requests',
      feature: 'service_requests',
    },
  ],
  [
    { label: 'Settings', icon: Settings, href: '/dashboard/settings' },
  ],
  [
    {
      label: 'Shared Links', icon: Share2, href: '/dashboard/shared',
      feature: 'sharing',
    },
    {
      label: 'Analytics', icon: BarChart3, href: '/dashboard/analytics',
      feature: 'analytics',
    },
    {
      label: 'Access', icon: ShieldCheck, href: '/dashboard/access',
      feature: 'access_admin',
    },
  ],
]

export function AppSidebar({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const pathname = usePathname()
  const { user } = useAuth()

  // Orientation-aware: tablet portrait stays off-canvas, tablet landscape
  // returns to the inline sidebar.
  const isDesktop = useDesktopLayout()

  const visibleSections = navSections
    .map((section) => section.filter((item) => {
      if (!user) return false
      return !item.feature || user.features?.[item.feature]
    }))
    .filter((section) => section.length > 0)

  return (
    <>
      {/* Overlay for mobile */}
      <div
        className={cn(
          'fixed inset-0 bg-black/60 z-40',
          isDesktop ? 'hidden' : open ? 'block' : 'hidden',
        )}
        onClick={() => onOpenChange(false)}
      />

      <aside
        style={{ left: isDesktop ? 0 : open ? 0 : '-16rem' }}
        className={cn(
          'flex flex-col h-screen bg-card border-r z-50 w-64 top-0',
          'transition-[left] duration-300 ease-out',
          isDesktop ? 'relative' : 'fixed',
        )}
      >
        {/* Header with close button */}
        <div className="flex items-center justify-between p-3 border-b">
          <Link href="/dashboard" className="flex items-center gap-2 font-semibold text-foreground">
            <Image src="/emalahleni-logo.png" alt="ECoP — Emalahleni Council Portal" className="h-6 w-6" width={24} height={24} />
            ECoP
          </Link>
          {!isDesktop && (
            <Button
              variant="ghost"
              size="icon"
              onClick={() => onOpenChange(false)}
            >
              <ChevronLeft size={20} />
            </Button>
          )}
        </div>

        {/* Nav */}
        <nav className="flex-1 overflow-y-auto py-4">
          {visibleSections.map((section, sectionIndex) => (
            <div
              key={section[0].href}
              className={cn(
                'space-y-1',
                sectionIndex > 0 && 'mt-3 border-t border-border pt-3',
              )}
            >
              {section.map((item) => {
                const isActive = pathname === item.href
                const Icon = item.icon
                const isIntegration = item.accent === 'orange'
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => onOpenChange(false)}
                    className={cn(
                      'flex items-center gap-3 px-3 text-sm font-medium rounded-md transition-colors',
                      item.description ? 'py-2 min-h-10' : 'h-10',
                      isActive
                        ? 'bg-secondary text-secondary-foreground'
                        : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
                    )}
                  >
                    <Icon
                      size={18}
                      className={cn(
                        'shrink-0',
                        isIntegration && 'text-orange-400',
                      )}
                    />
                    <span className="flex min-w-0 flex-col leading-tight">
                      <span className={cn(isIntegration && 'text-orange-500')}>
                        {item.label}
                      </span>
                      {item.description && (
                        <span className="text-[11px] font-normal text-muted-foreground">
                          {item.description}
                        </span>
                      )}
                    </span>
                  </Link>
                )
              })}
            </div>
          ))}
        </nav>
      </aside>
    </>
  )
}
