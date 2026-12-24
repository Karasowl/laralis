'use client'

import Image from 'next/image'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { CodeForm } from './CodeForm'

export interface Setup {
  secret: string
  qrCodeDataUrl: string
}

interface TwoStepSetupProps {
  setup: Setup
  onCode: (code: string) => Promise<string | null>
  onCancel: () => void
}

export function TwoStepSetup({ setup, onCode, onCancel }: TwoStepSetupProps) {
  const t = useTranslations('settings.security.twoStep')
  return (
    <div className="grid gap-6 rounded-lg border p-4 sm:p-6 md:grid-cols-2">
      <div className="space-y-4">
        <h3 className="font-semibold">{t('scanTitle')}</h3>
        <p className="text-sm text-muted-foreground">{t('scanText')}</p>
        <Image src={setup.qrCodeDataUrl} alt={t('qrAlt')} width={200} height={200} unoptimized className="mx-auto rounded-lg bg-white p-2" />
        <p className="text-sm text-muted-foreground">
          {t('manual')}
          <code className="mt-1 block select-all break-all font-semibold text-foreground">{setup.secret}</code>
        </p>
      </div>
      <div className="space-y-4">
        <h3 className="font-semibold">{t('codeTitle')}</h3>
        <CodeForm id="setup-code" label={t('codeLabel')} action={t('confirm')} onCode={onCode}>
          <Button type="button" variant="outline" onClick={onCancel}>
            {t('cancel')}
          </Button>
        </CodeForm>
      </div>
    </div>
  )
}
