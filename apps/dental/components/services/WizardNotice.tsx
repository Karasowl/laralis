'use client'

import type { ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'

interface WizardNoticeProps {
  children: ReactNode
  onClose: () => void
  /** What the person can do about it. Without it there is only a way out. */
  action?: { label: string; onClick: () => void }
}

/** Takes the place of the wizard when a service cannot be created yet. */
export function WizardNotice({ children, onClose, action }: WizardNoticeProps) {
  const tCommon = useTranslations('common')
  return (
    <div className="space-y-4">
      <p role="alert" className="text-sm text-muted-foreground">{children}</p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" className="px-5" onClick={onClose}>{tCommon(action ? 'cancel' : 'close')}</Button>
        {action && <Button type="button" className="px-5" onClick={action.onClick}>{action.label}</Button>}
      </div>
    </div>
  )
}
