'use client'

import { useEffect, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { useTheme } from 'next-themes'
import { User } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { profileOf, type UserMetadata } from '@/app/profile/ProfileClient'

interface AccountSummaryProps {
  user: { email?: string | null; user_metadata?: UserMetadata } | null
}

/** Who is signed in and how this device is set up. */
export function AccountSummary({ user }: AccountSummaryProps) {
  const t = useTranslations('settings.account')
  const tPreferences = useTranslations('settings.preferences')
  const locale = useLocale()
  const { theme } = useTheme()
  // The theme is only known in the browser.
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])

  if (!user) return <Skeleton className="h-80 w-full rounded-lg" />

  const { first_name: first, last_name: last } = profileOf(user.user_metadata)
  const rows = [
    { label: t('summary.language'), value: tPreferences(`language.options.${locale}`) },
    { label: t('summary.theme'), value: mounted ? tPreferences(`appearance.options.${theme ?? 'system'}`) : '' },
  ]
  return (
    <Card>
      <CardContent className="space-y-6 p-4 sm:p-6">
        <div className="flex flex-col items-center text-center">
          <div className="mb-4 flex h-24 w-24 items-center justify-center rounded-full bg-gradient-to-tr from-blue-500 to-violet-500">
            <User className="h-12 w-12 text-white" aria-hidden />
          </div>
          <p className="max-w-full break-words text-xl font-semibold">{`${first} ${last}`.trim() || t('noName')}</p>
          <p className="max-w-full break-all text-sm text-muted-foreground">{user.email}</p>
        </div>
        <dl className="space-y-4 text-sm">
          {rows.map(({ label, value }) => (
            <div key={label}>
              <dt className="text-xs uppercase tracking-wide text-muted-foreground">{label}</dt>
              <dd className="mt-1 font-medium">{value}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  )
}
