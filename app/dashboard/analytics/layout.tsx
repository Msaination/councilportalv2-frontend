import { FeatureGate } from '@/components/feature-gate'

export default function AnalyticsLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return <FeatureGate feature="analytics">{children}</FeatureGate>
}
