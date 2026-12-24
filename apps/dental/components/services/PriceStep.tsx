'use client'

import { useId, useState } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { AffixedNumber } from '@/app/services/components/AffixedNumber'
import { useOnScreen } from '@/components/pricing/use-on-screen'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { formatCurrency, pesosToCents } from '@/lib/money'
import { useClinicApi } from './call-api'
import { ROUNDINGS, servicePayload, type QuickService, type ServiceFigures } from './quick-service'
import { useProblemText } from './use-problem-text'
import { WizardForm } from './WizardForm'

interface PriceStepProps {
  service: QuickService
  figures: ServiceFigures
  /** Without it the price can only be read */
  canSetPrices: boolean
  /** The id of the new service, the same one while nothing in it changes */
  idFor: (service: object) => string | undefined
  onPrice: (typed: string) => void
  onRoundTo: (pesos: number) => void
  onBack: () => void
  onCreated: (service: { id: string; name: string }) => void
  onNameTaken: () => void
}

/** What the service costs, the price that comes out of it, and the button that stores both. The person can type another price. */
export function PriceStep({
  service, figures, canSetPrices, idFor, onPrice, onRoundTo, onBack, onCreated, onNameTaken,
}: PriceStepProps) {
  const t = useTranslations('services')
  const tCommon = useTranslations('common')
  const problemText = useProblemText()
  const callApi = useClinicApi()
  const roundingId = useId()
  const priceId = useId()
  const onScreen = useOnScreen()
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const { fixedCostCents, variableCostCents, costCents, priceCents, markup } = figures

  const create = async () => {
    if (saving) return
    setSaving(true)
    setProblem(null)
    const payload = servicePayload(service, figures, canSetPrices)
    const result = await callApi<{ id: string; name: string }>('/api/services', 'POST', { id: idFor(payload), ...payload })
    const reason = result.ok ? '' : problemText(result, t('saveError'))
    if (!onScreen.current) {
      // The wizard was closed in the meantime, and the treatment may already have another service
      if (result.ok) toast.success(t('wizard.created_after_closing', { name: payload.name }))
      else toast.error(t('wizard.not_created_after_closing', { name: payload.name, reason }))
      return
    }
    // The button stays off until the wizard closes, or pressing it again would create another one
    if (result.ok) return onCreated(result.data)
    setSaving(false)
    if (result.status === 409) onNameTaken()
    else setProblem(reason)
  }

  const lossText = () => {
    if (!canSetPrices) return t(priceCents > 0 ? 'margin_warning' : 'errors.price_unknown')
    return priceCents > 0
      ? t('wizard.price_below_cost', { cost: formatCurrency(costCents) })
      : t('wizard.price_zero', { price: formatCurrency(0) })
  }

  const rows = [
    [t('estMinutes'), Number(service.basics.minutes)],
    [t('fixed_cost_label'), formatCurrency(fixedCostCents)],
    [t('variable_cost_label'), formatCurrency(variableCostCents)],
    [t('fields.margin_pct'), markup === null ? '-' : Number(markup.toFixed(1))],
  ]

  return (
    <WizardForm
      onSubmit={(event) => {
        event.preventDefault()
        void create()
      }}
    >
      <div className="rounded-md border border-border p-3 space-y-2 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3">
            <span>{label}</span>
            <span className="font-medium">{value}</span>
          </div>
        ))}
        {canSetPrices && (
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor={roundingId} className="font-normal">{t('wizard.round_to')}</Label>
            <Select value={String(service.roundTo)} onValueChange={(pesos) => onRoundTo(Number(pesos))} disabled={saving}>
              <SelectTrigger id={roundingId} className="w-32">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ROUNDINGS.map((pesos) => (
                  <SelectItem key={pesos} value={String(pesos)} className="min-h-11">{formatCurrency(pesosToCents(pesos))}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>

      <AffixedNumber
        id={priceId}
        label={t('price_label')}
        affix="$"
        value={service.price ?? (priceCents / 100).toFixed(2)}
        onChange={onPrice}
        readOnly={saving || !canSetPrices}
      >
        <p>{t(canSetPrices ? 'target_price_helper' : 'errors.price_permission')}</p>
      </AffixedNumber>

      {priceCents < costCents && <p role="alert" className="text-sm text-destructive">{lossText()}</p>}
      {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" disabled={saving} onClick={onBack}>{tCommon('back')}</Button>
        {/* A disabled button would lose the keyboard, and Enter could not try again when it fails */}
        <Button type="submit" className="aria-disabled:opacity-50" disabled={priceCents === 0} aria-disabled={saving}>
          {tCommon(saving ? 'saving' : 'create')}
        </Button>
      </div>
    </WizardForm>
  )
}
