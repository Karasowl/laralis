'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { leaveNumberOnWheel } from '@/components/pricing/leave-number-on-wheel'
import { Loading } from '@/components/ui/loading'
import { usePermissions } from '@/hooks/use-permissions'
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

const NEW_SERVICE: ServiceBasics = { name: '', minutes: '30', markup: '60' }

/** Creates a service without leaving the treatment that needs it. */
export function ServiceQuickWizard(props: ServiceQuickWizardProps) {
  const box = useRef<HTMLDivElement>(null)

  // The dialog leaves the focus in the form behind it, where the Tab key would go on
  useEffect(() => {
    box.current?.focus({ preventScroll: true })
  }, [])

  return (
    <div ref={box} tabIndex={-1} className="outline-none" onWheel={leaveNumberOnWheel}>
      <WizardSteps {...props} />
    </div>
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
  const [roundTo, setRoundTo] = useState(50)
  const [takenName, setTakenName] = useState<string>()

  // The dialog keeps its scroll, so a step left at its end would open the next one without its first field
  const top = useRef<HTMLDivElement>(null)
  useEffect(() => {
    top.current?.scrollIntoView({ block: 'nearest' })
  }, [step])

  // When the role could not be read the API still decides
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

  const service: QuickService = { basics, quantities: recipe.quantities, roundTo }
  const figures = serviceFigures(service, recipe.catalog?.ok ? recipe.catalog.data : [], costs.perMinuteCents)

  return (
    <>
      <div ref={top} className="scroll-mt-4" />
      {step === 'basics' && (
        <BasicsStep
          basics={basics}
          takenName={takenName}
          onCancel={onCancel}
          onNext={(typed) => {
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
          onRoundTo={setRoundTo}
          onBack={() => setStep('recipe')}
          onCreated={({ id, name }) => onDone({ value: id, label: name })}
          onNameTaken={() => {
            setTakenName(basics.name)
            setStep('basics')
          }}
        />
      )}
    </>
  )
}
