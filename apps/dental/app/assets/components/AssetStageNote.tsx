'use client';

import { useLocale, useTranslations } from 'next-intl';
import { assetMonthlyDepreciation } from '@/app/api/assets/asset-record';
import { monthName } from '@/components/pricing/month-name';
import { assetStage } from '@/lib/calc/depreciacion';
import { formatCurrency } from '@/lib/money';
import type { Asset } from '@/lib/types';

/** Why an asset does not add to the costs yet, or that it is time to check whether it is still used */
export function AssetStageNote({ asset }: { asset: Asset }) {
  const t = useTranslations('assets.stage');
  const locale = useLocale();
  const stage = assetStage(asset);

  if (stage === 'worn_out') {
    return <p className="mt-1 text-xs font-normal text-amber-700 dark:text-amber-400">{t('worn_out')}</p>;
  }
  if (stage === 'coming') {
    const bought = String(asset.purchase_date);
    return (
      <p className="mt-1 text-xs font-normal text-muted-foreground">
        {t('coming', { amount: formatCurrency(assetMonthlyDepreciation(asset, bought)), month: monthName(bought, locale) })}
      </p>
    );
  }
  return null;
}
