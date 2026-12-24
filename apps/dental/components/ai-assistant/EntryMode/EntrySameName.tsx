'use client'

/**
 * Two people can be called the same, and their phone tells whether it is the one of now. It asks what
 * Patients asks, inside the window of Lara: hers is above any other.
 */
import { useEffect, useId, useRef } from 'react'
import { useTranslations } from 'next-intl'
import { Loader2 } from 'lucide-react'
import type { SameNamePatient } from '@/app/api/patients/errors'
import { useHurry } from '@/app/treatments/components/window-helpers'
import { cn } from '@/lib/utils'
import { EntryProblem, mainButton, plainButton } from './EntityFlow'
import type { EntryForm } from './use-entry-form'

interface EntrySameNameProps {
  form: EntryForm
  others: SameNamePatient[]
  /** Without it nobody knows here whether they have a phone */
  canSeePatients: boolean
}

export function EntrySameName({ form, others, canSeePatients }: EntrySameNameProps) {
  const t = useTranslations('patients')
  const tCommon = useTranslations('common')
  const saving = form.step === 'saving'
  const id = useId()
  const title = useRef<HTMLHeadingElement>(null)
  // The button that saves is where the one of the preview was, and the second tap of a hurry falls on it
  const { isTooSoon } = useHurry('same_name')

  useEffect(() => {
    title.current?.focus()
  }, [])

  return (
    <div role="alertdialog" aria-labelledby={`${id}-title`} aria-describedby={`${id}-text`} className="flex min-h-0 flex-1 flex-col" data-testid="lara-entry-same-name">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 sm:p-6">
        <h3 id={`${id}-title`} ref={title} tabIndex={-1} className="text-lg font-semibold outline-none">
          {t('same_name.title')}
        </h3>
        <ul className="divide-y divide-border overflow-hidden rounded-lg border">
          {others.map(({ name, phone }, index) => (
            <li key={index} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 p-3">
              <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{name}</span>
              <span className="text-sm text-muted-foreground">{phone || (canSeePatients && t('no_phone'))}</span>
            </li>
          ))}
        </ul>
        <p id={`${id}-text`} className="text-sm text-muted-foreground">
          {t('same_name.description')}
        </p>
        {form.problem && <EntryProblem text={form.problem} />}
      </div>

      <div className="flex shrink-0 flex-wrap gap-3 border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 group-data-[compact=true]/lara:py-2">
        <button
          type="button"
          onClick={() => !isTooSoon() && form.saveAsAnother()}
          disabled={saving}
          data-testid="lara-entry-same-name-save"
          className={cn(mainButton, 'w-full sm:w-auto sm:flex-1')}
        >
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          <span>{saving ? tCommon('saving') : t('same_name.save')}</span>
        </button>
        <button type="button" onClick={form.showPreview} disabled={saving} data-testid="lara-entry-same-name-back" className={cn(plainButton, 'flex-1 sm:flex-none')}>
          {t('same_name.back')}
        </button>
      </div>
    </div>
  )
}
