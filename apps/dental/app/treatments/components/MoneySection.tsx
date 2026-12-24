'use client'

import { useWatch } from 'react-hook-form'
import { useTranslations } from 'next-intl'
import { centsToPesos, formatCurrency, pesosToCents } from '@/lib/money'
import { usePatientCredit } from '@/lib/patients/use-patient-credit'
import { owedCents, sumOfCopies } from '../form-money'
import { DepositField } from './DepositField'
import { PendingBalanceFields, type MoneyFieldsProps } from './PricingFields'

interface MoneySectionProps extends MoneyFieldsProps {
  isNew: boolean
  isRefunded: boolean
  canCharge: boolean
  readOnly: boolean
}

type FormProps = Pick<MoneySectionProps, 'form' | 'isNew'>

/** What was paid and what is owed. Each state asks for it in its own way, and a cancelled one does not ask */
export function MoneySection({ form, errorText, isNew, isRefunded, canCharge, readOnly }: MoneySectionProps) {
  const t = useTranslations('treatments.money')
  const { control } = form
  const status = useWatch({ control, name: 'status' })
  const creditLeft = useWatch({ control, name: 'credit_left' })

  if (status === 'cancelled' || isRefunded) return null
  if (!canCharge) return <OwedNotice form={form} isNew={isNew} />
  if (creditLeft) return <Notice>{t('comesBack', { amount: formatCurrency(pesosToCents(creditLeft)) })}</Notice>

  return (
    <>
      {status === 'pending'
        ? <DepositField form={form} errorText={errorText} />
        : <PendingBalanceFields form={form} errorText={errorText} />}
      {!readOnly && <CreditNotice form={form} isNew={isNew} />}
    </>
  )
}

/** Whoever may not charge has nothing to fill in, and reads what is left to charge */
function OwedNotice({ form: { control }, isNew }: FormProps) {
  const t = useTranslations('treatments.money')
  const [status, sale_price, paid, pending_balance, creditLeft, quantity] = useWatch({
    control,
    name: ['status', 'sale_price', 'paid', 'pending_balance', 'credit_left', 'quantity'],
  })
  // Without the permission it is born owing everything, and so does one that is opened again
  const owesAll = isNew || creditLeft !== undefined
  const cents = owesAll ? pesosToCents(sale_price ?? 0) : owedCents({ status, sale_price, paid, pending_balance })
  const centsForAll = sumOfCopies(quantity, centsToPesos(cents))

  if (!sale_price) return null
  if (cents === 0) return <Notice>{t('nothingOwed')}</Notice>
  const values = { amount: formatCurrency(cents), count: quantity ?? 1, total: formatCurrency(centsForAll ?? cents) }
  return (
    <Notice>
      {[
        t(centsForAll === undefined ? 'owed' : 'owedEach', values),
        creditLeft && t('creditStays', { amount: formatCurrency(pesosToCents(creditLeft)) }),
        t('someoneCharges'),
      ].filter(Boolean).join(' ')}
    </Notice>
  )
}

/** The form does not use the credit, so it says where it is used. Otherwise nobody would know that there is any */
function CreditNotice({ form: { control }, isNew }: FormProps) {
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
