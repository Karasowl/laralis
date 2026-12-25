import Link from 'next/link'
import { useTranslations } from 'next-intl'

interface MissingTimeNoticeProps {
  /** Without it the person can only ask for them */
  canComplete: boolean
  /** From a form, so what is typed in it is not lost */
  newTab?: boolean
}

const PLACES = [
  { href: '/time', label: 'time_settings_link' },
  { href: '/fixed-costs', label: 'fixed_costs_link' },
] as const

/** The minutes of the clinic cost nothing yet, so every profit looks higher than it is. */
export function MissingTimeNotice({ canComplete, newTab = false }: MissingTimeNoticeProps) {
  const t = useTranslations('services')
  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
      <p>{t(canComplete ? 'time_settings_warning' : 'time_settings_warning_view_only')}</p>
      {canComplete && (
        <div className="flex flex-wrap gap-x-6">
          {PLACES.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              className="inline-flex min-h-11 items-center font-medium underline underline-offset-4"
              {...(newTab && { target: '_blank', rel: 'noopener' })}
            >
              {t(label)}
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
