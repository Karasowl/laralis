'use client'

import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { FileQuestion } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { FullPageMessage } from '@/components/ui/full-page-message'
import { usePageTitle } from '@/components/ui/page-title'

export default function NotFound() {
  const t = useTranslations('common.notFoundPage')
  usePageTitle(t('title'))

  return (
    <FullPageMessage
      icon={<FileQuestion />}
      title={t('title')}
      description={t('description')}
      action={
        <Button asChild>
          <Link href="/">{t('goHome')}</Link>
        </Button>
      }
    />
  )
}
