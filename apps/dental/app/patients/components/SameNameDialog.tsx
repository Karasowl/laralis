'use client'

import { useTranslations } from 'next-intl'
import type { SameNamePatient } from '@/app/api/patients/errors'
import { useHurry, useLastShown, useWindowFocus } from '@/app/treatments/components/window-helpers'
import { FormModal } from '@/components/ui/form-modal'

export interface SameNameDialogProps {
  /** Who already has the name of the patient that is being saved, or null while there is nothing to ask */
  others: SameNamePatient[] | null
  onClose: () => void
  /** It is somebody else with that name */
  onConfirm: () => void | Promise<void>
}

/** Two people can be called the same. Their phone tells whether it is the one who comes now */
export function SameNameDialog({ others, onClose, onConfirm }: SameNameDialogProps) {
  const t = useTranslations('patients')
  const isOpen = others !== null
  const shown = useLastShown(others) ?? []
  const { isTooSoon, isTouchedTooSoon } = useHurry(isOpen ? 'same_name' : undefined)
  useWindowFocus(isOpen)

  return (
    <FormModal
      open={isOpen}
      onOpenChange={(next) => !next && !isTouchedTooSoon() && onClose()}
      title={t('same_name.title')}
      onSubmit={async () => {
        if (!isTooSoon()) await onConfirm()
      }}
      cancelLabel={t('same_name.back')}
      submitLabel={t('same_name.save')}
      maxWidth="md"
    >
      <div className="space-y-4">
        <ul className="divide-y divide-border rounded-lg border border-border">
          {shown.map(({ name, phone }, index) => (
            <li key={index} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3">
              <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{name}</span>
              <span className="text-sm text-muted-foreground">{phone || t('no_phone')}</span>
            </li>
          ))}
        </ul>
        <p className="text-sm text-muted-foreground">{t('same_name.description')}</p>
      </div>
    </FormModal>
  )
}
