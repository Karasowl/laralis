'use client'

/** Window to create records by voice or by writing */
import { useCallback, useEffect, useState, type RefObject } from 'react'
import { useTranslations } from 'next-intl'
import { CheckCircle2, FileEdit, X } from 'lucide-react'
import { useUnsavedWork } from '@/hooks/use-unsaved-work'
import type { Permission } from '@/lib/permissions'
import { cn } from '@/lib/utils'
import { AssistantDialog, iconButton } from '../AssistantDialog'
import type { LaraClinic } from '../types'
import { useVisibleArea } from '../use-visible-area'
import { EntityFlow, plainButton } from './EntityFlow'
import { EntitySelector } from './EntitySelector'
import { EntryPreview } from './EntryPreview'
import { EntrySameName } from './EntrySameName'
import { useEntryForm } from './use-entry-form'
import { useValueFormat } from './use-value-format'

interface EntryAssistantProps {
  open: boolean
  onClose: () => void
  clinic: LaraClinic
  can: (permission: Permission) => boolean
  returnFocus: RefObject<HTMLElement>
}

const CLOSE_AFTER_MS = 2000

export function EntryAssistant({ open, onClose, clinic, can, returnFocus }: EntryAssistantProps) {
  const t = useTranslations('aiAssistant')
  const { short } = useVisibleArea()
  const { format, money } = useValueFormat(clinic)
  const form = useEntryForm(clinic, format)
  const { entity, step, data, leave } = form
  useUnsavedWork(step !== 'saved' && (Object.keys(data).length > 0 || form.draft.trim() !== ''))
  const [discarding, setDiscarding] = useState(false)

  const forget = useCallback(() => {
    setDiscarding(false)
    leave()
  }, [leave])

  useEffect(() => {
    if (step !== 'saved' || !open) return
    const timer = setTimeout(() => {
      onClose()
      forget()
    }, CLOSE_AFTER_MS)
    return () => clearTimeout(timer)
  }, [forget, onClose, open, step])

  const close = () => {
    setDiscarding(false)
    onClose()
  }
  const cancel = () => (Object.keys(data).length > 0 ? setDiscarding(true) : forget())

  const content = () => {
    if (!entity) {
      return (
        <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6">
          <EntitySelector can={can} onSelect={form.begin} />
        </div>
      )
    }
    if (step === 'saved') {
      return (
        <div role="status" className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center" data-testid="lara-entry-success">
          <CheckCircle2 className="h-16 w-16 text-green-600 animate-in zoom-in duration-300 dark:text-green-500" />
          <h3 className="text-xl font-semibold">{t('entry.saveSuccess')}</h3>
        </div>
      )
    }
    if (discarding) {
      return (
        <div role="alertdialog" aria-label={t('entry.discardTitle')} className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
          <h3 className="text-xl font-semibold">{t('entry.discardTitle')}</h3>
          <p className="text-sm text-muted-foreground">{t('entry.discardText')}</p>
          <div className="flex w-full max-w-sm gap-3">
            <button type="button" onClick={() => setDiscarding(false)} autoFocus className={cn(plainButton, 'flex-1')}>
              {t('entry.keepGoing')}
            </button>
            <button
              type="button"
              onClick={forget}
              data-testid="lara-entry-discard"
              className={cn(plainButton, 'flex-1 border-transparent bg-red-600 text-white hover:bg-red-700')}
            >
              {t('entry.discard')}
            </button>
          </div>
        </div>
      )
    }
    if (form.sameName) return <EntrySameName form={form} others={form.sameName} canSeePatients={can('patients.view')} />
    return step === 'asking' ? (
      <EntityFlow form={form} format={format} short={short} onCancel={cancel} />
    ) : (
      <EntryPreview form={form} format={format} money={money} onCancel={cancel} />
    )
  }

  return (
    <AssistantDialog
      open={open}
      onClose={close}
      label={t('entry.title')}
      testId="lara-entry-assistant"
      returnFocus={returnFocus}
      className="flex-col sm:max-w-2xl"
    >
      <header className="flex shrink-0 items-center justify-between gap-2 border-b bg-gradient-to-r from-blue-50 to-purple-50 p-4 dark:from-blue-950/20 dark:to-purple-950/20 sm:p-6 group-data-[compact=true]/lara:py-0">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-xl font-bold sm:text-2xl group-data-[compact=true]/lara:text-base">
            <FileEdit aria-hidden className="h-6 w-6 shrink-0" />
            <span className="truncate">{entity ? t(`entities.${entity}`) : t('entry.title')}</span>
          </h2>
          <p className="mt-1 text-sm text-muted-foreground group-data-[compact=true]/lara:hidden">{t('entry.subtitle')}</p>
        </div>
        <button type="button" onClick={close} className={iconButton} aria-label={t('entry.close')} data-testid="lara-entry-close">
          <X className="h-6 w-6" />
        </button>
      </header>
      {content()}
    </AssistantDialog>
  )
}
