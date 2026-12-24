'use client'

import Link from 'next/link'
import { useTranslations } from 'next-intl'

/** Why there is no break-even point to show, and where to fix it. */
export function ScenarioNote({ status, className }: { status: 'noCosts' | 'unreachable'; className?: string }) {
  const t = useTranslations('equilibrium.sections')

  return (
    <p className={className}>
      {status === 'unreachable' ? t('unreachable') : t.rich('noCosts', {
        link: (text) => (
          <Link
            href="/fixed-costs"
            className="font-medium text-foreground underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {text}
          </Link>
        ),
      })}
    </p>
  )
}
