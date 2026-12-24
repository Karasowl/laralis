'use client'

import { useTranslations } from 'next-intl'
import { priceBeforeDiscount } from '@/components/pricing/service-price'
import { FormSection } from '@/components/ui/form-field'
import { formatCurrency } from '@/lib/money'
import { draftOf, previewDiscount, type DiscountDraft } from './discount-form'
import { DiscountDialog, type DiscountDialogState } from './DiscountDialog'
import { DiscountNotice, PreviewCard } from './DiscountPreview'
import { hasDiscount, type ListedService } from './service-row'

interface SingleDiscountModalProps extends DiscountDialogState {
  service: ListedService | null
}

export function SingleDiscountModal({ service, ...state }: SingleDiscountModalProps) {
  const t = useTranslations('services')
  if (!service) return null

  const preview = (draft: DiscountDraft) => {
    const { beforeCents, afterCents, savingsCents, free, belowCost } = previewDiscount(service, draft)
    return (
      <FormSection title={t('bulk_discount_preview')}>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <PreviewCard label={t('price_before_discount')} value={formatCurrency(beforeCents)} />
          <PreviewCard label={t('final_price_with_discount')} value={formatCurrency(afterCents)} tone="price" />
          <PreviewCard label={t('savings_label')} value={formatCurrency(savingsCents)} tone="savings" />
        </div>
        {free && <DiscountNotice tone="warning">{t('discount_free', { price: formatCurrency(0) })}</DiscountNotice>}
        {belowCost && (
          <DiscountNotice tone="loss">
            <p className="font-medium">{t('margin_warning')}</p>
            <p>{t('base_cost')}: {formatCurrency(service.total_cost_cents ?? 0)}</p>
          </DiscountNotice>
        )}
        <DiscountNotice tone="info">{t('single_discount_info')}</DiscountNotice>
      </FormSection>
    )
  }

  return (
    <DiscountDialog
      {...state}
      title={t('apply_discount')}
      description={service.name ?? ''}
      applyLabel={t('apply_discount')}
      maxWidth="lg"
      initial={draftOf(service)}
      rules={{ priceCents: priceBeforeDiscount(service), removable: hasDiscount(service) }}
      preview={preview}
    />
  )
}
