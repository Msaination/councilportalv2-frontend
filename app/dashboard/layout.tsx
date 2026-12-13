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
import '@/app/globals.css'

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
