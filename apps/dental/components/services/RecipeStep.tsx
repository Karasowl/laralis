'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Loading } from '@/components/ui/loading'
import { formatCurrency } from '@/lib/money'
import { foldText, isQuantity, type CatalogSupply } from './quick-service'
import { QuickSupplyForm } from './QuickSupplyForm'
import { SupplyRow } from './SupplyRow'
import { useProblemText } from './use-problem-text'
import type { Recipe } from './use-recipe'
import { WizardField } from './WizardField'

const NO_SUPPLIES: CatalogSupply[] = []

interface RecipeStepProps {
  recipe: Recipe
  variableCostCents: number
  canCreate: boolean
  canDelete: boolean
  onBack: () => void
  onNext: () => void
}

/** Supplies that the new service uses, with their quantities in portions. */
export function RecipeStep({ recipe, variableCostCents, canCreate, canDelete, onBack, onNext }: RecipeStepProps) {
  const t = useTranslations('services')
  const tCommon = useTranslations('common')
  const problemText = useProblemText()
  const [search, setSearch] = useState('')
  const [refusals, setRefusals] = useState(0)
  const [reminded, setReminded] = useState(false)
  const box = useRef<HTMLDivElement>(null)

  const { catalog, quantities, newSupply } = recipe
  const { isDirty: supplyNotAdded } = newSupply.formState
  const supplies = catalog?.ok ? catalog.data : NO_SUPPLIES
  const found = useMemo(() => {
    const words = foldText(search).split(' ')
    return supplies.filter(({ name }) => words.every((word) => foldText(name).includes(word)))
  }, [supplies, search])

  // The wrong quantity may be out of sight in a long list
  useEffect(() => {
    if (refusals === 0) return
    const input = box.current?.querySelector<HTMLInputElement>('[aria-invalid="true"]')
    input?.focus({ preventScroll: true })
    input?.closest('li')?.scrollIntoView({ block: 'center' })
  }, [refusals])

  useEffect(() => {
    if (!supplyNotAdded) setReminded(false)
  }, [supplyNotAdded])

  const goOn = () => {
    if (!Object.values(quantities).every(isQuantity)) {
      setSearch('')
      setRefusals((count) => count + 1)
    } else if (supplyNotAdded) setReminded(true)
    else onNext()
  }

  return (
    <div className="space-y-4">
      <WizardField
        label={t('supplies_section')}
        placeholder={t('searchSupplyPlaceholder')}
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      <div ref={box} tabIndex={-1} className="max-h-72 overflow-y-auto rounded-md border border-border !outline-none">
        {!catalog && <Loading compact message={tCommon('loading')} />}
        {catalog && !catalog.ok && (
          <div className="p-4 space-y-3">
            <p role="alert" className="text-sm text-destructive">{problemText(catalog, t('wizard.supplies_error'))}</p>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                // The button goes away with the notice, and the keyboard would go back to the start of the window
                box.current?.focus()
                void recipe.reload()
              }}
            >
              {t('wizard.retry')}
            </Button>
          </div>
        )}
        {found.length > 0 && <p className="border-b border-border px-3 py-2 text-xs text-muted-foreground bg-muted/40">{t('wizard.recipe_hint')}</p>}
        {catalog?.ok && found.length === 0 && (
          <p className="p-4 text-sm text-muted-foreground">{t(supplies.length > 0 ? 'no_supplies_found' : 'noSuppliesAvailable')}</p>
        )}
        <ul className="divide-y divide-border">
          {found.map((supply) => (
            <SupplyRow
              key={supply.id}
              supply={supply}
              quantity={quantities[supply.id]}
              wrong={refusals > 0 && supply.id in quantities && !isQuantity(quantities[supply.id])}
              onQuantity={recipe.setQuantity}
              onRemove={recipe.removeLine}
              onDelete={canDelete ? recipe.deleteSupply : undefined}
            />
          ))}
        </ul>
      </div>

      {catalog?.ok && canCreate && (
        <QuickSupplyForm
          form={newSupply}
          reminded={reminded}
          onCreate={recipe.createSupply}
          onAdded={() => {
            // New ones go first
            setSearch('')
            if (box.current) box.current.scrollTop = 0
          }}
        />
      )}

      <div className="flex justify-between text-sm border border-border rounded-md px-3 py-2">
        <span className="text-muted-foreground">{t('variable_cost_label')}</span>
        <span className="font-medium">{formatCurrency(variableCostCents)}</span>
      </div>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onBack}>{tCommon('back')}</Button>
        <Button type="button" onClick={goOn}>{tCommon('next')}</Button>
      </div>
    </div>
  )
}
