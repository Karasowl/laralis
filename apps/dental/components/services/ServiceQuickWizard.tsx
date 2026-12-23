'use client'

import * as React from 'react'
import { Button } from '@/components/ui/button'
import { NumericInput } from '@/components/ui/numeric-input'
import { useRouter } from 'next/navigation'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Loading } from '@/components/ui/loading'
import { usePermissions } from '@/hooks/use-permissions'
import { useTranslations } from 'next-intl'
import { formatCurrency } from '@/lib/money'
import { BasicsStep } from './BasicsStep'
import { serviceFigures, servicePayload, type QuickService, type ServiceBasics } from './quick-service'
import { RecipeStep } from './RecipeStep'
import { ScheduleStep } from './ScheduleStep'
import { useClinicCosts } from './use-clinic-costs'
import { useRecipe } from './use-recipe'
import { WizardNotice } from './WizardNotice'

interface WizardProps {
  onDone: (opt: { value: string; label: string }) => void
  onCancel: () => void
}

const NEW_SERVICE: ServiceBasics = { name: '', minutes: '30', markup: '60' }
const ROUND_TO_PESOS = 50

export function ServiceQuickWizard({ onDone, onCancel }: WizardProps) {
  const router = useRouter()
  const t = useTranslations('services')
  const tCommon = useTranslations('common')

  const { can, loading: loadingRole } = usePermissions()
  const { costs, reload } = useClinicCosts()

  const [step, setStep] = React.useState<1 | 2 | 3>(1)
  const [basics, setBasics] = React.useState(NEW_SERVICE)

  const recipe = useRecipe()

  const [loading, setLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const supplies = recipe.catalog?.ok ? recipe.catalog.data : []
  const service: QuickService = {
    basics,
    quantities: recipe.quantities,
    roundTo: ROUND_TO_PESOS,
  }
  const { fixedCostCents, variableCostCents, priceCents } = serviceFigures(service, supplies, costs?.perMinuteCents ?? 0)

  async function handleCreateService() {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/services', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(servicePayload(service, priceCents))
      })
      if (!res.ok) {
        const txt = await res.text()
        throw new Error(txt || 'Failed to create service')
      }
      const js = await res.json()
      const data = js?.data || js
      onDone({ value: data.id, label: data.name })
    } catch (e: any) {
      setError(e?.message || 'Error')
    } finally {
      setLoading(false)
    }
  }

  async function handleCreateSupplyInline(form: { name: string; presentation: string; price: number; portions: number }) {
    setLoading(true)
    setError(null)
    try {
      // If a supply with same (case-insensitive) name already exists, avoid duplicate creation
      const existing = supplies.find(s => s.name.trim().toLowerCase() === form.name.trim().toLowerCase())
      if (existing) {
        recipe.addSupply(existing)
        setLoading(false)
        return
      }
      const res = await fetch('/api/supplies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ name: form.name, category: 'insumo', presentation: form.presentation, price_pesos: form.price, portions: form.portions })
      })
      if (!res.ok) throw new Error('No se pudo crear el insumo')
      const js = await res.json()
      recipe.addSupply(js.data)
    } catch (e: any) {
      setError(e?.message || 'Error al crear insumo')
    } finally {
      setLoading(false)
    }
  }

  async function deleteSupplyFromCatalog(id: string) {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/supplies/${id}`, { method: 'DELETE', credentials: 'include' })
      if (!res.ok) throw new Error('No se pudo eliminar el insumo')
      recipe.dropSupply(id)
    } catch (e: any) {
      setError(e?.message || 'Error al eliminar insumo')
    } finally {
      setLoading(false)
    }
  }

  if (loadingRole || costs === undefined) return <Loading compact message={t('wizard.loading')} />
  if (costs === null) {
    return <WizardNotice onClose={onCancel} action={{ label: t('wizard.retry'), onClick: reload }}>{t('wizard.costs_error')}</WizardNotice>
  }
  if (costs.missing === 'schedule' && can('settings.edit')) return <ScheduleStep onSaved={reload} onCancel={onCancel} />
  if (costs.missing === 'fixed_costs' && can('fixed_costs.create')) {
    const openFixedCosts = { label: t('wizard.open_fixed_costs'), onClick: () => router.push('/fixed-costs') }
    return <WizardNotice onClose={onCancel} action={openFixedCosts}>{t('wizard.fixed_costs_missing')}</WizardNotice>
  }
  if (costs.missing) return <WizardNotice onClose={onCancel}>{t('wizard.costs_hidden')}</WizardNotice>

  return (
    <div className="space-y-6">
      {error && <div className="text-sm text-destructive">{String(error)}</div>}

      {step === 1 && (
        <BasicsStep
          basics={basics}
          onCancel={onCancel}
          onNext={(typed) => {
            setBasics(typed)
            setStep(2)
          }}
        />
      )}

      {step === 2 && (
        <RecipeStep
          recipe={recipe}
          variableCostCents={variableCostCents}
          onDelete={(supply) => {
            if (confirm('¿Eliminar este insumo del catálogo? Esta acción no se puede deshacer.')) deleteSupplyFromCatalog(supply.id)
          }}
          onBack={() => setStep(1)}
          onNext={() => setStep(3)}
        >
          <div className="pt-2 border-t">
            <div className="text-sm font-medium mb-2">Crear insumo rápido</div>
            <InlineSupplyCreate onCreate={handleCreateSupplyInline} loading={loading} />
          </div>
        </RecipeStep>
      )}

      {step === 3 && (
        <div className="space-y-4">
          <div className="rounded-md border p-3 space-y-2 text-sm">
            <div className="flex justify-between"><span>Minutos</span><span className="font-medium">{basics.minutes}</span></div>
            <div className="flex justify-between"><span>Costo fijo</span><span className="font-medium">{formatCurrency(fixedCostCents)}</span></div>
            <div className="flex justify-between"><span>Costo variable</span><span className="font-medium">{formatCurrency(variableCostCents)}</span></div>
            <div className="flex justify-between"><span>Recargo sobre costo</span><span className="font-medium">{basics.markup}%</span></div>
            <div className="flex justify-between"><span>Redondeo</span><span className="font-medium">{ROUND_TO_PESOS}</span></div>
            <div className="flex justify-between text-base"><span>Precio</span><span className="font-semibold">{formatCurrency(priceCents)}</span></div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setStep(2)}>{tCommon('back')}</Button>
            <Button disabled={loading} onClick={handleCreateService}>{loading ? tCommon('saving') : tCommon('create')}</Button>
          </div>
        </div>
      )}
    </div>
  )
}

function InlineSupplyCreate({ onCreate, loading }: { onCreate: (f: { name: string; presentation: string; price: number; portions: number }) => void | Promise<void>; loading?: boolean }) {
  const t = useTranslations('services')
  const [name, setName] = React.useState('')
  const [presentation, setPresentation] = React.useState('Paquete 100u')
  const [price, setPrice] = React.useState<number | ''>('' as any)
  const [portions, setPortions] = React.useState<number | ''>('' as any)

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
      <div className="grid gap-1">
        <Label>Nombre</Label>
        <Input placeholder={t('supplyNamePlaceholder')} value={name} onChange={e => setName(e.target.value)} />
      </div>
      <div className="grid gap-1">
        <Label>Presentación</Label>
        <Input placeholder={t('supplyPresentationPlaceholder')} value={presentation} onChange={e => setPresentation(e.target.value)} />
      </div>
      <div className="grid gap-1">
        <Label>Precio total (MXN)</Label>
        <NumericInput placeholder="0" inputMode="decimal" min={0} value={price} onChange={setPrice} />
      </div>
      <div className="grid gap-1">
        <Label>Porciones por presentación</Label>
        <div className="flex gap-2 flex-col sm:flex-row">
          <NumericInput className="flex-1" placeholder="1" min={1} value={portions} onChange={setPortions} />
          <Button className="whitespace-nowrap" disabled={loading || !name || price === '' || portions === '' || Number(portions) < 1}
            onClick={() => onCreate({ name, presentation, price: Number(price || 0), portions: Number(portions || 0) })}>Agregar</Button>
        </div>
      </div>
    </div>
  )
}
