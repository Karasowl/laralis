'use client'

import { useWatch } from 'react-hook-form'
import { useTranslations } from 'next-intl'
import { formatCurrency, pesosToCents } from '@/lib/money'
import { usePatientCredit } from '@/lib/patients/use-patient-credit'
import { owedCents } from '../form-money'
import { DepositField } from './DepositField'
import { PendingBalanceFields, type MoneyFieldsProps } from './PricingFields'

interface MoneySectionProps extends MoneyFieldsProps {
  isNew: boolean
  isRefunded: boolean
  /** Whether this person can charge what it owes once it is saved */
  canCharge: boolean
}

/** What was paid and what is owed. Each state asks for it in its own way, and a cancelled one does not ask */
export function MoneySection({ form, errorText, isNew, isRefunded, canCharge }: MoneySectionProps) {
  const t = useTranslations('treatments.money')
  const { control } = form
  const status = useWatch({ control, name: 'status' })
  const creditLeft = useWatch({ control, name: 'credit_left' })
  const isOpen = status !== 'cancelled' && !isRefunded

  if (creditLeft && status !== 'cancelled') {
    return <Notice>{t('comesBack', { amount: formatCurrency(pesosToCents(creditLeft)) })}</Notice>
  }

  return (
    <>
      {status === 'pending' && <DepositField form={form} errorText={errorText} />}
      {status === 'completed' && !isRefunded && <PendingBalanceFields form={form} errorText={errorText} />}
      {isOpen && canCharge && <CreditNotice form={form} isNew={isNew} />}
    </>
  )
}

/** The form does not use the credit, so it says where it is used. Otherwise nobody would know that there is any */
function CreditNotice({ form: { control }, isNew }: Pick<MoneySectionProps, 'form' | 'isNew'>) {
  const t = useTranslations('treatments.money')
  const patientId = useWatch({ control, name: 'patient_id' })
  const { balanceCents } = usePatientCredit(patientId)
  const [status, sale_price, paid, pending_balance] = useWatch({
    control,
    name: ['status', 'sale_price', 'paid', 'pending_balance'],
  })
  const isOwed = owedCents({ status, sale_price, paid, pending_balance }) > 0

  if (balanceCents <= 0 || (!isNew && !isOwed)) return null
  return <Notice>{t('hasCredit', { amount: formatCurrency(balanceCents) })}</Notice>
}

const Notice = ({ children }: { children: string }) => (
  <p role="status" className="rounded-lg bg-muted p-4 text-sm">{children}</p>
)
