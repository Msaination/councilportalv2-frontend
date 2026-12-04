import { FeatureGate } from '@/components/feature-gate'

export default function SharedLinksLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return <FeatureGate feature="sharing">{children}</FeatureGate>
}
