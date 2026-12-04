/**
 * FeatureGate — blocks a dashboard route when its module is off or the
 * signed-in user is not entitled. The API enforces the same rule; this only
 * prevents a dead page from rendering.
 */

'use client'

import { useAuth } from '@/components/auth-provider'
import { Card, CardContent } from '@/components/ui/card'
import { Lock } from 'lucide-react'
import type { PortalFeature } from '@/lib/api'

export function FeatureGate({
  feature,
  children,
}: {
  feature: PortalFeature
  children: React.ReactNode
}) {
  const { user, loading } = useAuth()

  if (loading) {
    return (
      <div className="p-6">
        <div className="h-8 w-48 rounded bg-muted animate-pulse" />
      </div>
    )
  }

  if (!user) {
    return null
  }

  if (!user.features?.[feature]) {
    return (
      <div className="p-6 max-w-3xl mx-auto">
        <Card>
          <CardContent className="p-6 flex items-start gap-3">
            <Lock size={20} className="mt-0.5 shrink-0 text-muted-foreground" />
            <div>
              <p className="font-medium">This feature is not available</p>
              <p className="text-sm text-muted-foreground mt-1">
                It is either switched off for the portal or not granted to your
                account. Ask the superadmin if you need access.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    )
  }

  return <>{children}</>
}
