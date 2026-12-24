'use client'

import { useTranslations } from 'next-intl'
import { FormSection } from '@/components/ui/form-field'
import { formatCurrency } from '@/lib/money'
import { draftOf, previewDiscountForAll, type DiscountDraft } from './discount-form'
import { DiscountDialog, type DiscountDialogState } from './DiscountDialog'
import { DiscountNotice, PreviewCard } from './DiscountPreview'
import { hasDiscount, type ListedService } from './service-row'

interface BulkDiscountModalProps extends DiscountDialogState {
  services: ListedService[]
}

export function BulkDiscountModal({ services, ...state }: BulkDiscountModalProps) {
  const t = useTranslations('services')
  const discounted = services.filter(hasDiscount).length

  const notice = ({ discount_type }: DiscountDraft) =>
    discount_type === 'none' && discounted > 0 ? (
      <DiscountNotice tone="warning">
        <p className="font-medium">{t('bulk_discount_removes', { count: discounted })}</p>
        <p>{t('bulk_discount_removes_description', { count: discounted })}</p>
      </DiscountNotice>
    ) : (
      <DiscountNotice tone="warning">
        <p className="font-medium">{t('bulk_discount_warning')}</p>
        <p>{t('bulk_discount_warning_description', { count: services.length })}</p>
        {discounted > 0 && <p>{t('bulk_discount_replaces', { count: discounted })}</p>}
      </DiscountNotice>
    )

  const preview = (draft: DiscountDraft) => {
    if (!(Number(draft.discount_value) > 0)) return null
    const { beforeCents, afterCents, savingsCents, free, belowCost } = previewDiscountForAll(services, draft)
    return (
      <FormSection title={t('bulk_discount_preview')}>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <PreviewCard label={t('total_services')} value={services.length} />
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
      initial={draftOf(null)}
      rules={{ removable: discounted > 0 }}
      notice={notice}
      preview={preview}
    />
  )
}
