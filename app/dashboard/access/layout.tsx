import { FeatureGate } from '@/components/feature-gate'

export default function AccessLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return <FeatureGate feature="access_admin">{children}</FeatureGate>
}
