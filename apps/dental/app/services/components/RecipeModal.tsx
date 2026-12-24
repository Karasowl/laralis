'use client'

import { useMemo } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useTranslations } from 'next-intl'
import { FormProvider, useForm } from 'react-hook-form'
import { z } from 'zod'
import { leaveNumberOnWheel } from '@/components/pricing/leave-number-on-wheel'
import { Card } from '@/components/ui/card'
import { FormModal } from '@/components/ui/form-modal'
import { formatCurrency } from '@/lib/money'
import { FocusedContent } from './FocusedContent'
import { RecipeChangedNotice } from './RecipeChangedNotice'
import { EMPTY_LINE, RecipeLines } from './RecipeLines'
import {
  changedRecipe,
  recipeDraft,
  recipeDraftCostCents,
  recipeDraftSchema,
  type EditableService,
  type RecipeDraftLine,
} from './service-draft'
import { SupplyMultiSelector } from './SupplyMultiSelector'
import { useRecipeOfOthers } from './use-recipe-of-others'
import { useRecipeSupplies, useSeveralSupplies, type ClinicSupplies } from './use-recipe-supplies'

interface RecipeModalProps {
  service: EditableService
  clinicSupplies: ClinicSupplies
  onClose: () => void
  onSave: (payload: Record<string, unknown>) => Promise<boolean>
}

const recipeSchema = z.object({ supplies: recipeDraftSchema })

/** Only the supplies of a service, without going through the rest of its data. */
export function RecipeModal({ service, clinicSupplies, onClose, onSave }: RecipeModalProps) {
  const t = useTranslations('services')
  const tCommon = useTranslations('common')
  const defaultValues = useMemo(() => {
    const lines = recipeDraft(service)
    return { supplies: lines.length > 0 ? lines : [EMPTY_LINE] }
  }, [service])
  const form = useForm<{ supplies: RecipeDraftLine[] }>({ resolver: zodResolver(recipeSchema), defaultValues })
  const { opened, changes, save } = useRecipeOfOthers(form, service, onSave)
  const { prices, options } = useRecipeSupplies(clinicSupplies.supplies, opened as any)
  const several = useSeveralSupplies(form)
  const lines = form.watch('supplies')

  const submit = form.handleSubmit(async () => {
    const recipe = changedRecipe(lines, opened ?? service)
    if (!recipe || (await save({ supplies: recipe }))) onClose()
  })

  return (
    <>
      <FormModal
        open
        onOpenChange={(open) => !open && onClose()}
        title={`${t('manage_supplies')} - ${service.name}`}
        description={t('supplies_section_hint')}
        cancelLabel={tCommon('cancel')}
        submitLabel={tCommon('save')}
        onSubmit={submit}
        maxWidth="lg"
        // A long word in the name of the service or of a supply takes more lines instead of being cut
        className="flex flex-col [overflow-wrap:anywhere]"
      >
        <FocusedContent>
          <div className="space-y-4" onWheel={leaveNumberOnWheel}>
            <Card className="p-4 bg-muted flex justify-between items-center gap-2">
              <span className="text-sm font-medium">{t('variableCost')}</span>
              <span className="text-lg font-bold">{formatCurrency(recipeDraftCostCents(lines, prices))}</span>
            </Card>
            <RecipeChangedNotice changes={changes} />
            <FormProvider {...form}>
              <RecipeLines options={options} clinicSupplies={clinicSupplies} onAddSeveral={() => several.setOpen(true)} />
            </FormProvider>
          </div>
        </FocusedContent>
      </FormModal>
      <SupplyMultiSelector
        open={several.open}
        onOpenChange={several.setOpen}
        clinicSupplies={clinicSupplies}
        onConfirm={several.add}
        alreadySelectedIds={lines.map((line) => line.supply_id).filter(Boolean)}
        t={t}
      />
    </>
  )
}
