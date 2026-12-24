'use client'

import type { SaveResult } from '@/hooks/use-treatments'
import { withChanges, type PendingChange } from '../change-questions'
import type { TreatmentChanges } from '../treatment-form-values'
import { PaymentDialog } from './PaymentDialog'

interface ChangeWindowsProps {
  /** The change that waits for an answer, or null while there is none */
  asking: PendingChange | null
  onClose: () => void
  /** Saves the change with what was answered. The window stays open while it can be tried again */
  onAnswer: (answer: TreatmentChanges) => Promise<SaveResult>
}

/** What has to be answered before a change is saved. The menu of the list and the form ask the same */
export function ChangeWindows({ asking, onClose, onAnswer }: ChangeWindowsProps) {
  return (
    <PaymentDialog
      open={asking?.question === 'charge'}
      onOpenChange={(open) => !open && onClose()}
      treatment={asking && withChanges(asking.treatment, asking.changes)}
      onSubmit={(_id, amountCents, balanceCents) => onAnswer({ pending_balance_cents: balanceCents - amountCents })}
      onLeaveOwed={() => onAnswer({})}
    />
  )
}
