'use client'

import { useMemo } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useTranslations } from 'next-intl'
import { FormProvider, useForm } from 'react-hook-form'
import { useDialogSave } from '@/app/assets/use-dialog-save'
import { isDiscountOverPrice } from '@/components/pricing/service-price'
import { FormModal } from '@/components/ui/form-modal'
import { FocusedContent } from './FocusedContent'
import { EMPTY_LINE } from './RecipeLines'
import {
  draftFromService,
  newServiceDraft,
  serviceDraftSchema,
  serviceFigures,
  servicePayload,
  type EditableService,
  type ServiceDraft,
} from './service-draft'
import { ServiceForm } from './ServiceForm'
import { SupplyMultiSelector } from './SupplyMultiSelector'
import { useCategoryLabeler } from './use-category-labeler'
import { useRecipeOfOthers } from './use-recipe-of-others'
import { useRecipeSupplies, useSeveralSupplies, type ClinicSupplies } from './use-recipe-supplies'

interface CategoryOption {
  id?: string
  code?: string | null
  name?: string | null
  display_name?: string | null
}

interface ServiceEditorModalProps {
  /** Null to create a new one */
  service: EditableService | null
  clinicSupplies: ClinicSupplies
  categories: CategoryOption[]
  families?: string[]
  /** Undefined while it is being read, null when it cannot be known */
  costPerMinuteCents: number | null | undefined
  canSetPrices: boolean
  /** Without it, whoever finds that the cost of the minutes is missing can only ask for it */
  canCompleteCosts?: boolean
  onClose: () => void
  onSave: (payload: Record<string, unknown>, newId?: string) => Promise<boolean>
}

const NEW_SERVICE_CATEGORY = 'otros'

/** Services keep the code or the name of their category. The selector only knows the name. */
function categoryName(categories: CategoryOption[], stored: string): string | undefined {
  const wanted = stored.trim().toLowerCase()
  const match = categories.find((category) =>
    [category.display_name, category.name, category.code, category.id].some((key) => key?.toLowerCase() === wanted)
  )
  return match?.display_name || match?.name || undefined
}

/** It is mounted when it opens, so each service starts with its own data. */
export function ServiceEditorModal({
  service, clinicSupplies, categories, families = [], costPerMinuteCents, canSetPrices, canCompleteCosts = false, onClose, onSave,
}: ServiceEditorModalProps) {
  const t = useTranslations('services')
  const tCommon = useTranslations('common')
  const initialDraft = useMemo(() => {
    const draft = service ? draftFromService(service) : newServiceDraft(NEW_SERVICE_CATEGORY)
    return draft.supplies.length > 0 ? draft : { ...draft, supplies: [EMPTY_LINE] }
  }, [service])
  const form = useForm<ServiceDraft>({ resolver: zodResolver(serviceDraftSchema), defaultValues: initialDraft })
  const { opened, changes, save: saveService } = useRecipeOfOthers(form, service, onSave)
  const { prices, options } = useRecipeSupplies(clinicSupplies.supplies, opened as any)
  const labelOf = useCategoryLabeler(categories)
  const several = useSeveralSupplies(form)
  const save = useDialogSave(true, saveService, onClose)

  const draft = form.watch()
  const figures = serviceFigures(draft, costPerMinuteCents, prices)

  const submit = form.handleSubmit(async () => {
    // Nobody typed a price, and it cannot be worked out without a cost. That is not a free service.
    // For who cannot type it the API works it out, and says so when it cannot.
    if (canSetPrices && !draft.priceRules && figures.priceCents === 0) {
      form.setError('price', { message: 'services.errors.price_missing' }, { shouldFocus: true })
      return
    }
    const payload = servicePayload(draft, figures, canSetPrices, opened ?? undefined)
    // Only for a new price: a service that was stored like that can still change its name
    if (
      'original_price_cents' in payload &&
      isDiscountOverPrice(figures.priceCents, service?.discount_type ?? 'none', Number(service?.discount_value ?? 0))
    ) {
      form.setError('price', { message: 'services.errors.discount_over_price' }, { shouldFocus: true })
      return
    }
    await save(payload)
  })

  return (
    <>
      <FormModal
        open
        onOpenChange={(open) => !open && onClose()}
        title={service ? t('edit_service') : t('create_service')}
        description={service ? t('editServiceDesc') : t('addServiceDesc')}
        onSubmit={submit}
        isSubmitting={costPerMinuteCents === undefined}
        maxWidth="2xl"
        className="flex flex-col"
        cancelLabel={tCommon('cancel')}
        submitLabel={tCommon('save')}
      >
        <FocusedContent>
          <FormProvider {...form}>
            <ServiceForm
              service={service}
              families={families}
              categoryLabel={categoryName(categories, draft.category) ?? labelOf(draft.category) ?? draft.category}
              clinicSupplies={clinicSupplies}
              supplyOptions={options}
              recipeChanges={changes}
              onAddSeveral={() => several.setOpen(true)}
              figures={figures}
              costPerMinuteCents={costPerMinuteCents}
              canSetPrices={canSetPrices}
              canCompleteCosts={canCompleteCosts}
            />
          </FormProvider>
        </FocusedContent>
      </FormModal>
      <SupplyMultiSelector
        open={several.open}
        onOpenChange={several.setOpen}
        clinicSupplies={clinicSupplies}
        onConfirm={several.add}
        alreadySelectedIds={draft.supplies.map((line) => line.supply_id).filter(Boolean)}
        t={t}
      />
    </>
  )
}
