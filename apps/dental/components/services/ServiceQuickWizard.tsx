'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { useNewId } from '@/app/assets/use-dialog-save'
import { FocusedContent } from '@/app/services/components/FocusedContent'
import { leaveNumberOnWheel } from '@/components/pricing/leave-number-on-wheel'
import { useDoubleTapGuard } from '@/components/pricing/use-double-tap-guard'
import { Loading } from '@/components/ui/loading'
import { usePermissions } from '@/hooks/use-permissions'
import { PROPOSED_MARKUP_PCT, PROPOSED_PRICE_STEP_CENTS } from '@/lib/calc/tarifa'
import { centsToPesos } from '@/lib/money'
import { BasicsStep } from './BasicsStep'
import { PriceStep } from './PriceStep'
import { serviceFigures, type QuickService, type ServiceBasics } from './quick-service'
import { RecipeStep } from './RecipeStep'
import { ScheduleStep } from './ScheduleStep'
import { useClinicCosts } from './use-clinic-costs'
import { useRecipe } from './use-recipe'
import { WizardNotice } from './WizardNotice'

interface ServiceQuickWizardProps {
  onDone: (option: { value: string; label: string }) => void
  onCancel: () => void
}

const NEW_SERVICE: ServiceBasics = { name: '', minutes: '30', markup: String(PROPOSED_MARKUP_PCT) }

/** Creates a service without leaving the treatment that needs it. */
export function ServiceQuickWizard(props: ServiceQuickWizardProps) {
  return (
    <FocusedContent onWheel={leaveNumberOnWheel}>
      <WizardSteps {...props} />
    </FocusedContent>
  )
}

function WizardSteps({ onDone, onCancel }: ServiceQuickWizardProps) {
  const t = useTranslations('services.wizard')
  const router = useRouter()
  const { can, loading: loadingRole, error: roleError } = usePermissions()
  const { costs, reload } = useClinicCosts()
  const recipe = useRecipe()

  const [step, setStep] = useState<'basics' | 'recipe' | 'price'>('basics')
  const [basics, setBasics] = useState(NEW_SERVICE)
  const [roundTo, setRoundTo] = useState(centsToPesos(PROPOSED_PRICE_STEP_CENTS))
  // The last one touched rules: the price that was typed, or the markup and the rounding
  const [price, setPrice] = useState<string | null>(null)
  const [takenName, setTakenName] = useState<string>()
  const { idFor } = useNewId()

  const top = useRef<HTMLDivElement>(null)
  // On a phone the button of a step takes the place of the one before
  const leaveOutDoubleTap = useDoubleTapGuard(step)
  useEffect(() => {
    // The dialog keeps its scroll, so a step left at its end would open the next one without its first field
    top.current?.scrollIntoView({ block: 'nearest' })
  }, [step])

  // When the role could not be read the API still decides
  const canSetPrices = Boolean(roleError) || can('services.set_prices')
  if (!loadingRole && !roleError && !can('services.create')) return <WizardNotice onClose={onCancel}>{t('no_permission')}</WizardNotice>
  if (loadingRole || costs === undefined) return <Loading compact message={t('loading')} />
  if (costs === null) {
    return <WizardNotice onClose={onCancel} action={{ label: t('retry'), onClick: reload }}>{t('costs_error')}</WizardNotice>
  }
  if (costs.missing === 'schedule' && can('settings.edit')) return <ScheduleStep onSaved={reload} onCancel={onCancel} />
  if (costs.missing === 'fixed_costs' && can('fixed_costs.create')) {
    const openFixedCosts = { label: t('open_fixed_costs'), onClick: () => router.push('/fixed-costs') }
    return <WizardNotice onClose={onCancel} action={openFixedCosts}>{t('fixed_costs_missing')}</WizardNotice>
  }
  if (costs.missing) return <WizardNotice onClose={onCancel}>{t('costs_hidden')}</WizardNotice>

  const service: QuickService = { basics, quantities: recipe.quantities, roundTo, price }
  const figures = serviceFigures(service, recipe.catalog?.ok ? recipe.catalog.data : [], costs.perMinuteCents)

  return (
    <div onClickCapture={leaveOutDoubleTap}>
      <div ref={top} className="scroll-mt-4" />
      {step === 'basics' && (
        <BasicsStep
          basics={basics}
          takenName={takenName}
          canSetPrices={canSetPrices}
          onCancel={onCancel}
          onNext={(typed) => {
            if (typed.markup !== basics.markup) setPrice(null)
            setBasics(typed)
            setStep('recipe')
          }}
        />
      )}
      {step === 'recipe' && (
        <RecipeStep
          recipe={recipe}
          variableCostCents={figures.variableCostCents}
          canCreate={can('supplies.create')}
          canDelete={can('supplies.delete')}
          onBack={() => setStep('basics')}
          onNext={() => setStep('price')}
        />
      )}
      {step === 'price' && (
        <PriceStep
          service={service}
          figures={figures}
          canSetPrices={canSetPrices}
          idFor={idFor}
          onPrice={setPrice}
          onRoundTo={(pesos) => {
            setRoundTo(pesos)
            setPrice(null)
          }}
          onBack={() => setStep('recipe')}
          onCreated={({ id, name }) => onDone({ value: id, label: name })}
          onNameTaken={() => {
            setTakenName(basics.name)
            setStep('basics')
          }}
        />
      )}
    </div>
  )
}
