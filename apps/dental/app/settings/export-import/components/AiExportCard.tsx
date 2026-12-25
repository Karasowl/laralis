'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Loader2, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useCurrentClinic } from '@/hooks/use-current-clinic'
import { downloadJson } from './download'
import { Notice } from './Notice'
import { TransferCard } from './TransferCard'

const CONTENTS = ['snapshot', 'full', 'both'] as const

/** Downloads the current clinic in a file meant to be given to an AI assistant. */
export function AiExportCard() {
  const t = useTranslations('export')
  const { currentClinic } = useCurrentClinic()
  const [content, setContent] = useState<(typeof CONTENTS)[number]>('both')
  const [exporting, setExporting] = useState(false)
  const [result, setResult] = useState<'done' | 'notAllowed' | 'exportFailed' | null>(null)

  const exportClinic = async () => {
    if (!currentClinic) return
    setExporting(true)
    setResult(null)
    try {
      const response = await fetch(`/api/clinic/${currentClinic.id}/export?type=${content}`)
      if (response.ok) downloadJson(await response.json(), 'laralis-ia', currentClinic.name)
      setResult(response.ok ? 'done' : response.status === 403 ? 'notAllowed' : 'exportFailed')
    } catch {
      setResult('exportFailed')
    } finally {
      setExporting(false)
    }
  }

  return (
    <TransferCard
      icon={Sparkles}
      tone="from-purple-500 to-pink-500"
      title={t('ai.title')}
      description={t('ai.description', { clinic: currentClinic?.name ?? '' })}
    >
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2" role="group" aria-label={t('ai.contents')}>
          {CONTENTS.map((option) => (
            <Button
              key={option}
              type="button"
              variant={content === option ? 'default' : 'secondary'}
              aria-pressed={content === option}
              onClick={() => setContent(option)}
              className="px-4"
            >
              {t(`ai.types.${option}`)}
            </Button>
          ))}
        </div>
        <p className="text-sm text-muted-foreground">{t(`ai.descriptions.${content}`)}</p>
      </div>
      <p className="text-sm text-muted-foreground">{t('ai.warning')}</p>
      <Button
        onClick={exportClinic}
        disabled={exporting || !currentClinic}
        variant="outline"
        className="w-full sm:w-auto"
        size="lg"
      >
        {exporting ? (
          <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
        ) : (
          <Sparkles className="mr-2 h-4 w-4" aria-hidden />
        )}
        <span>{t(exporting ? 'actions.exporting' : 'ai.action')}</span>
      </Button>
      {result && (
        <Notice
          kind={result === 'done' ? 'success' : 'error'}
          title={t(result === 'done' ? 'ai.success' : `errors.${result}`)}
        />
      )}
    </TransferCard>
  )
}
