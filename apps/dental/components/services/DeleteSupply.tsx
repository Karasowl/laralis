'use client'

import { useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { useDoubleTapGuard } from '@/components/pricing/use-double-tap-guard'
import { Button } from '@/components/ui/button'
import type { ApiResult } from './call-api'
import type { CatalogSupply } from './quick-service'
import { useProblemText } from './use-problem-text'

interface DeleteSupplyProps {
  supply: CatalogSupply
  onDelete: (id: string) => Promise<ApiResult<unknown>>
  onClose: () => void
}

/** Asks inside the row, because the confirmation dialogs of the app open behind the wizard. */
export function DeleteSupply({ supply, onDelete, onClose }: DeleteSupplyProps) {
  const t = useTranslations()
  const problemText = useProblemText()
  const [deleting, setDeleting] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const leaveOutDoubleTap = useDoubleTapGuard()

  // It may open below the visible part of the list
  useEffect(() => {
    box.current?.scrollIntoView({ block: 'nearest' })
  }, [problem])

  const confirm = async () => {
    if (deleting) return
    setDeleting(true)
    const result = await onDelete(supply.id)
    if (!result.ok) setProblem(problemText(result, t('supplies.deleteError')))
    setDeleting(false)
  }

  return (
    <div ref={box} className="space-y-3 rounded-md bg-muted/40 p-3" onClickCapture={leaveOutDoubleTap}>
      <p role="alert" className="text-sm break-words">
        {problem ? <span className="text-destructive">{problem}</span> : t('services.wizard.delete_supply', { name: supply.name })}
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" className="px-4" onClick={onClose}>{t('common.cancel')}</Button>
        {/* A disabled button would lose the keyboard, and Enter could not try again when it fails */}
        <Button
          type="button"
          variant="destructive"
          className="px-4 aria-disabled:opacity-50"
          aria-disabled={deleting}
          onClick={confirm}
        >
          {t(deleting ? 'common.deleting' : 'common.delete')}
        </Button>
      </div>
    </div>
  )
}
