'use client'

/**
 * Dashboard layout — wraps all routes under /app/dashboard/
 * with a collapsible sidebar + top header.
 */

import { AppSidebar } from '@/components/app-sidebar'
import { AppHeader } from '@/components/app-header'
import { AuthProvider, useAuth } from '@/components/auth-provider'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useRouter, usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { getAdminSession, returnToAdmin } from '@/lib/api'
import { TrainingBanner } from '@/components/training-banner'
import { Button } from '@/components/ui/button'
import { UserCog } from 'lucide-react'
import '@/app/globals.css'

/** Visible only while a superadmin is viewing the portal as another user. */
function ImpersonationBar({ username }: { username: string }) {
  // Derived on each render: the parked admin session is client-only state.
  if (!getAdminSession()) return null

  const restore = () => {
    if (returnToAdmin()) {
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.href = '/dashboard'
    }
  }

  return (
    <div className="flex items-center justify-between gap-3 bg-amber-500 px-4 py-1.5 text-sm font-medium text-black">
      <span className="truncate">
        Viewing the portal as <strong>{username}</strong> — changes you make
        apply to this account.
      </span>
      <Button size="sm" variant="secondary" className="h-7 gap-1" onClick={restore}>
        <UserCog size={14} /> Return to admin
      </Button>
    </div>
  )
}

function LoadingSpinner() {
  return (
    <div className="flex h-screen items-center justify-center">
      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
    </div>
  )
}

/** Guards the dashboard shell using the session the provider already loaded,
 *  so the layout and every page share one /api/auth/me/ call instead of two. */
function DashboardShell({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const pathname = usePathname()
  const { user, loading } = useAuth()
  const [sidebarOpen, setSidebarOpen] = useState(false)

  useEffect(() => {
    if (loading) return
    if (!user) {
      router.replace('/login')
    } else if (user.must_change_password && pathname !== '/dashboard/profile') {
      router.replace('/dashboard/profile?force=1')
    }
  }, [router, pathname, user, loading])

  if (loading || !user) {
    return <LoadingSpinner />
  }

  return (
    <TooltipProvider>
      <div className="flex h-screen overflow-hidden">
        <AppSidebar open={sidebarOpen} onOpenChange={setSidebarOpen} />
        <div className="flex-1 flex flex-col overflow-hidden">
          <TrainingBanner />
          <ImpersonationBar username={user.username} />
          <AppHeader onMenuClick={() => setSidebarOpen(true)} />
          <main className="flex-1 overflow-y-auto">
            {children}
          </main>
        </div>
      </div>
    </TooltipProvider>
  )
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <AuthProvider>
      <DashboardShell>{children}</DashboardShell>
    </AuthProvider>
  )
}
