/**
 * Folder breadcrumb trail.
 *
 * Reads `Category.breadcrumbs`, which the API sends outermost-first and
 * already ACL-resolved. A step the caller cannot open is shown without a
 * link: the folder is real and explains the path, but promising a click
 * that lands on a 404 is worse than saying plainly that it is closed.
 */

import Link from 'next/link'
import { ChevronRight, Lock } from 'lucide-react'
import type { Category } from '@/lib/api'

export function Breadcrumbs({ category }: { category: Category }) {
  const trail = category.breadcrumbs ?? []

  return (
    <nav aria-label="Breadcrumb" className="mb-2">
      <ol className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
        <li>
          <Link href="/dashboard#resources" className="hover:text-foreground">
            Resources
          </Link>
        </li>

        {trail.map((crumb) => (
          <li key={crumb.id} className="flex items-center gap-1">
            <ChevronRight size={13} className="shrink-0 opacity-60" />
            {crumb.can_view ? (
              <Link
                href={`/dashboard/collections/${crumb.slug}`}
                className="hover:text-foreground"
              >
                {crumb.title}
              </Link>
            ) : (
              <span
                aria-disabled="true"
                title="Access denied — this folder is restricted"
                className="flex cursor-not-allowed items-center gap-1 text-muted-foreground/70"
              >
                <Lock size={11} className="shrink-0 text-red-500" />
                {crumb.title}
              </span>
            )}
          </li>
        ))}

        <li className="flex items-center gap-1">
          <ChevronRight size={13} className="shrink-0 opacity-60" />
          <span aria-current="page" className="font-medium text-foreground">
            {category.title}
          </span>
        </li>
      </ol>
    </nav>
  )
}
