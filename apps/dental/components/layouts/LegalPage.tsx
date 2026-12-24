'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'
import { useLocale, useTranslations } from 'next-intl'
import { ArrowLeft } from 'lucide-react'
import { ContentLayout } from '@/components/layouts/ContentLayout'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { usePageTitle } from '@/components/ui/page-title'
import { CONTACT_EMAIL } from '@/lib/contact'

interface LegalPageProps {
  namespace: 'privacy' | 'terms'
  icon: ReactNode
  sections: readonly string[]
  /** Day the text last changed, YYYY-MM-DD. It is part of the document: do not calculate it. */
  lastUpdated: string
}

export function LegalPage({ namespace, icon, sections, lastUpdated }: LegalPageProps) {
  const t = useTranslations(namespace)
  const locale = useLocale()
  usePageTitle(t('title'))

  const date = new Date(`${lastUpdated}T12:00:00`).toLocaleDateString(locale === 'en' ? 'en-US' : 'es-MX', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })

  return (
    <ContentLayout>
      <div className="mx-auto max-w-5xl">
        <Card className="border-2 bg-white/95 shadow-2xl dark:bg-gray-800/95">
          <CardHeader className="border-b px-6 pb-6 text-center sm:px-8 sm:pb-8 lg:px-12">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 text-primary sm:mb-6 sm:h-20 sm:w-20 [&>svg]:h-7 [&>svg]:w-7 sm:[&>svg]:h-10 sm:[&>svg]:w-10">
              {icon}
            </div>
            <h1 className="text-2xl font-bold tracking-tight sm:text-4xl lg:text-5xl">{t('title')}</h1>
            <p className="mt-3 text-sm text-muted-foreground sm:text-base">{t('lastUpdated', { date })}</p>
          </CardHeader>

          <CardContent className="space-y-8 px-6 pb-8 pt-6 sm:space-y-10 sm:px-8 sm:pt-8 lg:px-12">
            {sections.filter((section) => section !== 'contact' || CONTACT_EMAIL).map((section) => (
              <section key={section} className="space-y-3 sm:space-y-4">
                <h2 className="text-xl font-semibold text-foreground sm:text-2xl lg:text-3xl">
                  {t(`sections.${section}.title`)}
                </h2>
                <p className="whitespace-pre-line text-base leading-relaxed text-muted-foreground sm:text-lg lg:text-xl">
                  {t(`sections.${section}.content`, { email: CONTACT_EMAIL })}
                </p>
              </section>
            ))}

            <div className="border-t pt-4 sm:pt-6">
              {/* A link and not "go back": this page also opens in its own tab, where there is nothing behind */}
              <Button asChild variant="outline" className="w-full sm:w-auto">
                <Link href="/">
                  <ArrowLeft className="mr-2 h-4 w-4" />
                  {t('backToHome')}
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </ContentLayout>
  )
}
