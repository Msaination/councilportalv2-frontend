import { FeatureGate } from '@/components/feature-gate'

export default function ServiceRequestsLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return <FeatureGate feature="service_requests">{children}</FeatureGate>
}
