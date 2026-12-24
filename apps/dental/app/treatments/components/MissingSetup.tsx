'use client'

import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { ExternalLink } from 'lucide-react'

/** Where to fix what the clinic has not set up yet. In another tab, because this one has what they wrote */
export function MissingSetup() {
  const t = useTranslations()
  const links = [{ href: '/time', label: t('time.title') }, { href: '/fixed-costs', label: t('fixedCosts.title') }]

  return (
    <div id="missing-setup" role="alert" className="mb-4 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-900/20 dark:text-amber-200">
      <p>{t('treatments.errors.costPerMinuteMissing')}</p>
      <div className="mt-1 flex flex-wrap gap-x-4">
        {links.map((link) => (
          <Link key={link.href} href={link.href} target="_blank" className="inline-flex min-h-[44px] items-center gap-1 underline">
            {link.label}
            <ExternalLink aria-hidden className="h-3.5 w-3.5" />
          </Link>
        ))}
      </div>
    </div>
  )
}
