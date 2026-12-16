'use client'

/**
 * TrainingBanner — an unmissable strip on every dashboard page when the API is
 * not the live production instance. The single most common training accident is
 * a staff member believing they are on the live portal.
 */

import { useAuth } from '@/components/auth-provider'
import { GraduationCap } from 'lucide-react'

export function TrainingBanner() {
  const { user } = useAuth()
  const environment = user?.environment
  if (!environment || environment.is_production) return null

  return (
    <div
      role="status"
      className="flex items-center justify-center gap-2 bg-amber-500 px-3 py-1 text-center text-xs font-semibold text-black"
    >
      <GraduationCap size={14} className="shrink-0" />
      <span>
        TRAINING ENVIRONMENT ({environment.name}) — this is a practice copy.
        Complaints and service requests cannot be changed here, and nothing you
        do affects the live portal.
      </span>
    </div>
  )
}
