'use client'

import { useTranslations } from 'next-intl'
import { FormSection } from '@/components/ui/form-field'
import { formatCurrency } from '@/lib/money'
import { previewDiscountForAll, type DiscountDraft } from './discount-form'
import { DiscountDialog, type DiscountDialogState } from './DiscountDialog'
import { DiscountNotice, PreviewCard } from './DiscountPreview'
import { hasDiscount, hasOwnDiscount, type ListedService } from './service-row'

interface BulkDiscountModalProps extends DiscountDialogState {
  services: ListedService[]
}

// Whoever opens it wants to put a discount. Taking them all off has to be chosen.
const READY_TO_APPLY: DiscountDraft = { discount_type: 'percentage', discount_value: '', discount_reason: '' }

export function BulkDiscountModal({ services, ...state }: BulkDiscountModalProps) {
  const t = useTranslations('services')
  const discounted = services.filter(hasDiscount).length
  const changing = services.filter((service) => !hasOwnDiscount(service))
  const own = services.length - changing.length
  const replaced = changing.filter(hasDiscount).length

  const removalNotice = discounted > 0 && (
    <DiscountNotice tone="warning">
      <p className="font-medium">{t('bulk_discount_removes', { count: discounted })}</p>
      <p>{t('bulk_discount_removes_description', { count: discounted })}</p>
    </DiscountNotice>
  )
  const applyNotice =
    changing.length > 0 ? (
      <DiscountNotice tone="warning">
        <p className="font-medium">{t('bulk_discount_changes', { count: changing.length })}</p>
        {replaced > 0 && <p>{t('bulk_discount_replaces', { count: replaced })}</p>}
        {own > 0 && <p>{t('bulk_discount_keeps', { count: own })}</p>}
        <p>{t('bulk_discount_no_undo')}</p>
      </DiscountNotice>
    ) : (
      <DiscountNotice tone="warning">
        <p className="font-medium">{t('bulk_discount_all_own')}</p>
        <p>{t('bulk_discount_all_own_description')}</p>
      </DiscountNotice>
    )

  const preview = (draft: DiscountDraft) => {
    if (changing.length === 0 || !(Number(draft.discount_value) > 0)) return null
    const { beforeCents, afterCents, savingsCents, free, belowCost } = previewDiscountForAll(changing, draft)
    return (
      <FormSection title={t('bulk_discount_preview')}>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <PreviewCard label={t('total_services')} value={changing.length} />
          <PreviewCard label={t('price_sum_before')} value={formatCurrency(beforeCents)} />
          <PreviewCard
            label={t('price_sum_after')}
            value={formatCurrency(afterCents)}
            note={`-${formatCurrency(savingsCents)} ${t('total_discount')}`}
            tone="price"
          />
        </div>
        {free > 0 && (
          <DiscountNotice tone="warning">{t('bulk_discount_free', { count: free, price: formatCurrency(0) })}</DiscountNotice>
        )}
        {belowCost > 0 && <DiscountNotice tone="loss">{t('bulk_discount_below_cost', { count: belowCost })}</DiscountNotice>}
        <DiscountNotice tone="info">{t('bulk_discount_info')}</DiscountNotice>
      </FormSection>
    )
  }

  return (
    <DiscountDialog
      {...state}
      title={t('bulk_discount_title')}
      description={t('bulk_discount_description')}
      applyLabel={t('apply_bulk_discount')}
      maxWidth="2xl"
      initial={READY_TO_APPLY}
      rules={{ removable: discounted > 0, applicable: changing.length > 0 }}
      notice={({ discount_type }) => (discount_type === 'none' ? removalNotice : applyNotice)}
      preview={preview}
    />
  )
}
