import { FeatureGate } from '@/components/feature-gate'

export default function CalendarLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return <FeatureGate feature="calendar">{children}</FeatureGate>
}
