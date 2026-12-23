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
import { redondearA } from '@/lib/money'
import { calculateFixedCost } from '@/lib/calc/tarifa'
import { Trash2 } from 'lucide-react'
import { ScheduleStep } from './ScheduleStep'
import { useClinicCosts } from './use-clinic-costs'
import { WizardNotice } from './WizardNotice'

interface WizardProps {
  onDone: (opt: { value: string; label: string }) => void
  onCancel: () => void
}

type SupplyRow = {
  id: string
  name: string
  cost_per_portion_cents: number
}

export function ServiceQuickWizard({ onDone, onCancel }: WizardProps) {
  const router = useRouter()
  const t = useTranslations('services')
  const tCommon = useTranslations('common')

  const { can, loading: loadingRole } = usePermissions()
  const { costs, reload } = useClinicCosts()

  const [step, setStep] = React.useState<1 | 2 | 3>(1)
  const [name, setName] = React.useState('')
  const [minutes, setMinutes] = React.useState<number>(30)
  const [margin, setMargin] = React.useState<number>(60)
  const [roundTo, setRoundTo] = React.useState<number>(50)

  const [supplies, setSupplies] = React.useState<SupplyRow[]>([])
  const [search, setSearch] = React.useState('')
  const [selected, setSelected] = React.useState<Record<string, number>>({}) // supplyId -> qty
  const [extraVariablePesos, setExtraVariablePesos] = React.useState<number>(0)

  const [loading, setLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  // Load initial supplies
  React.useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const url = '/api/supplies?limit=200'
        const res = await fetch(url, { credentials: 'include' })
        const js = await res.json()
        if (!cancelled) {
          const list = (js?.data || []) as any[]
          // De-dup by case-insensitive name, keep the first
          const seen = new Set<string>()
          const deduped: SupplyRow[] = []
          for (const s of list) {
            const key = String(s.name || '').trim().toLowerCase()
            if (key && !seen.has(key)) {
              seen.add(key)
              deduped.push({ id: s.id, name: s.name, cost_per_portion_cents: Math.round(s.cost_per_portion_cents || (s.price_cents / Math.max(1, s.portions))) })
            }
          }
          setSupplies(deduped)
        }
      } catch {}
    }
    load()
    return () => { cancelled = true }
  }, [])

  const filteredSupplies = React.useMemo(() => {
    const q = search.toLowerCase()
    return supplies.filter(s => !q || s.name.toLowerCase().includes(q))
  }, [supplies, search])

  const variableCostCents = React.useMemo(() => {
    const fromRecipe = Object.entries(selected).reduce((acc, [id, qty]) => {
      const row = supplies.find(s => s.id === id)
      if (!row || !qty) return acc
      return acc + row.cost_per_portion_cents * qty
    }, 0)
    const extraCents = Math.round((extraVariablePesos || 0) * 100)
    return fromRecipe + extraCents
  }, [selected, supplies, extraVariablePesos])

  const fixedCostCents = calculateFixedCost(minutes, costs?.perMinuteCents ?? 0)
  const priceCents = React.useMemo(() => {
    const base = fixedCostCents + variableCostCents
    const withMargin = Math.round(base * (1 + (margin || 0) / 100))
    return redondearA(withMargin, roundTo * 100)
  }, [fixedCostCents, variableCostCents, margin, roundTo])

  const canContinueStep1 = name.trim().length > 1 && minutes > 0

  async function handleCreateService() {
    setLoading(true)
    setError(null)
    try {
      const suppliesPayload = Object.entries(selected)
        .filter(([, qty]) => (qty || 0) > 0)
        .map(([supply_id, qty]) => ({ supply_id, qty }))

      const res = await fetch('/api/services', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ name, est_minutes: minutes, supplies: suppliesPayload })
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
        setSelected(prev => ({ ...prev, [existing.id]: (prev[existing.id] || 0) + 1 }))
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
      const s = js?.data
      const row: SupplyRow = { id: s.id, name: s.name, cost_per_portion_cents: Math.round(s.cost_per_portion_cents) }
      setSupplies(prev => [row, ...prev])
      setSelected(prev => ({ ...prev, [row.id]: 1 }))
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
      setSupplies(prev => prev.filter(s => s.id !== id))
      setSelected(prev => { const c = { ...prev }; delete c[id]; return c })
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
        <div className="space-y-4">
          <div className="grid gap-3">
            <div className="grid gap-2">
              <Label>Nombre del servicio</Label>
              <Input value={name} onChange={e => setName(e.target.value)} placeholder={t('servicePlaceholder')} />
            </div>
            <div className="grid gap-2">
              <Label>Duración (min)</Label>
              <Input type="number" value={minutes} onChange={e => setMinutes(Math.max(1, Number(e.target.value || 0)))} />
            </div>
            <div className="grid gap-2">
              <Label>Recargo sobre costo %</Label>
              <Input type="number" value={margin} onChange={e => setMargin(Math.max(0, Number(e.target.value || 0)))} />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onCancel}>{tCommon('cancel')}</Button>
            <Button disabled={!canContinueStep1} onClick={() => setStep(2)}>{tCommon('next')}</Button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <div className="grid gap-2">
            <Label>Insumos (receta clínica)</Label>
            <Input placeholder={t('searchSupplyPlaceholder')} value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <div className="max-h-72 overflow-y-auto rounded-md border divide-y">
            {filteredSupplies.length > 0 && (
              <div className="px-3 py-2 text-xs text-muted-foreground bg-muted/40 flex justify-between">
                <span>Insumo / Costo por porción</span>
                <span>Cant.</span>
              </div>
            )}
            {filteredSupplies.length === 0 && (
              <div className="p-4 text-sm text-muted-foreground">Sin insumos. Crea uno abajo.</div>
            )}
            {filteredSupplies.map((s) => {
              const qty = selected[s.id] || 0
              return (
                <div key={s.id} className="flex items-center justify-between gap-3 p-3">
                  <div className="min-w-0">
                    <div className="font-medium truncate">{s.name}</div>
                    <div className="text-xs text-muted-foreground">Costo por porción: {formatCurrency(s.cost_per_portion_cents)}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Input aria-label="Cantidad" placeholder={t('quantityPlaceholder')} type="number" className="w-24 sm:w-28" value={qty} onChange={e => setSelected(prev => ({ ...prev, [s.id]: Math.max(0, Number(e.target.value || 0)) }))} />
                    {qty > 0 && (
                      <Button type="button" variant="ghost" size="icon" title="Quitar de la receta" onClick={() => setSelected(prev => ({ ...prev, [s.id]: 0 }))}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        if (confirm('¿Eliminar este insumo del catálogo? Esta acción no se puede deshacer.')) {
                          deleteSupplyFromCatalog(s.id)
                        }
                      }}
                      title="Eliminar del catálogo"
                    >
                      Eliminar
                    </Button>
                  </div>
                </div>
              )
            })}
          </div>

          {/* Inline supply creation */}
          <div className="pt-2 border-t">
            <div className="text-sm font-medium mb-2">Crear insumo rápido</div>
            <InlineSupplyCreate onCreate={handleCreateSupplyInline} loading={loading} />
          </div>

          {/* Extra variable cost capture (e.g., otros gastos por caso) */}
          <div className="grid sm:grid-cols-2 gap-3 items-end">
            <div className="grid gap-1">
              <Label>Otros costos variables (MXN) — opcional</Label>
              <Input
                type="number"
                inputMode="decimal"
                placeholder="0"
                value={extraVariablePesos}
                onFocus={e => e.currentTarget.select()}
                onChange={e => setExtraVariablePesos(Number(e.target.value || 0))}
              />
            </div>
            <div className="flex justify-between text-sm sm:self-center border rounded-md px-3 py-2">
              <div className="text-muted-foreground">Costo variable</div>
              <div className="font-medium">{formatCurrency(variableCostCents)}</div>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setStep(1)}>{tCommon('back')}</Button>
            <Button onClick={() => setStep(3)}>{tCommon('next')}</Button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="space-y-4">
          <div className="rounded-md border p-3 space-y-2 text-sm">
            <div className="flex justify-between"><span>Minutos</span><span className="font-medium">{minutes}</span></div>
            <div className="flex justify-between"><span>Costo fijo</span><span className="font-medium">{formatCurrency(fixedCostCents)}</span></div>
            <div className="flex justify-between"><span>Costo variable</span><span className="font-medium">{formatCurrency(variableCostCents)}</span></div>
            <div className="flex justify-between"><span>Recargo sobre costo</span><span className="font-medium">{margin}%</span></div>
            <div className="flex justify-between"><span>Redondeo</span><span className="font-medium">{roundTo}</span></div>
            <div className="flex justify-between text-base"><span>Precio</span><span className="font-semibold">{formatCurrency(priceCents)}</span></div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setStep(2)}>{tCommon('back')}</Button>
            <Button disabled={loading || !name} onClick={handleCreateService}>{loading ? tCommon('saving') : tCommon('create')}</Button>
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
