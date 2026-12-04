import { FeatureGate } from '@/components/feature-gate'

export default function ComplaintsLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return <FeatureGate feature="complaints">{children}</FeatureGate>
}
