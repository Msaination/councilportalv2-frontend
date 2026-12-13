'use client'

/**
 * WardSwitcher — lets a user granted "Switch wards" choose which ward their
 * CCMS complaints and service requests are scoped to. Hidden for everyone
 * else: their ward is fixed on the profile.
 */

import { useEffect, useState } from 'react'
import { MapPin } from 'lucide-react'
import { fetchWorkingWard, setWorkingWard, type WorkingWard } from '@/lib/api'

const WARD_COUNT = 36

export function WardSwitcher() {
  const [state, setState] = useState<WorkingWard | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetchWorkingWard()
      .then((data) => {
        if (!cancelled) setState(data)
      })
      .catch(() => {
        // Not a switcher, or the profile is not loaded yet — stay hidden.
        if (!cancelled) setState({ ward: null, active_ward: null, can_switch: false })
      })
    return () => { cancelled = true }
  }, [])

  if (!state?.can_switch) return null

  const change = async (value: string) => {
    setSaving(true)
    try {
      const next = await setWorkingWard(value ? Number(value) : null)
      setState(next)
      // Reload so CCMS and service requests refetch for the new ward.
      window.location.reload()
    } finally {
      setSaving(false)
    }
  }

  return (
    <label className="inline-flex items-center gap-1.5 rounded-full border border-white/30 bg-white/10 px-2.5 py-1 text-[11px] text-white">
      <MapPin size={12} />
      <span className="sr-only">Working ward</span>
      <select
        aria-label="Working ward"
        value={state.active_ward ?? ''}
        disabled={saving}
        onChange={(e) => void change(e.target.value)}
        className="bg-transparent text-[11px] font-medium text-white outline-none [&>option]:text-foreground"
      >
        <option value="">
          {state.ward == null ? 'No ward' : `Ward ${state.ward}`}
        </option>
        {Array.from({ length: WARD_COUNT }, (_, i) => i + 1)
          .filter((ward) => ward !== state.ward)
          .map((ward) => (
            <option key={ward} value={ward}>Ward {ward}</option>
          ))}
      </select>
    </label>
  )
}
