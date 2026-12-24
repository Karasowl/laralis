/**
 * Depreciation calculations for equipment and assets
 */

import { toClinicDateISO } from '@/lib/date-utils';

export interface DepreciationParams {
  totalInvestmentCents: number;
  depreciationMonths: number;
}

export interface DepreciableAsset {
  purchase_price_cents?: unknown;
  depreciation_months?: unknown;
  /** YYYY-MM-DD. Without it the asset counts since always */
  purchase_date?: unknown;
}

export type AssetStage = 'coming' | 'in_use' | 'worn_out';

/** Months counted from the year zero, null when the date cannot be read */
const monthNumber = (date: unknown): number | null => {
  const found = /^(\d{4})-(\d{2})/.exec(String(date ?? ''));
  return found && Number(found[1]) * 12 + Number(found[2]);
};

/** Whether an asset is still to be bought, in use, or past the months it was going to last */
export function assetStage(asset: DepreciableAsset, today: string = toClinicDateISO()): AssetStage {
  const bought = monthNumber(asset.purchase_date);
  const now = monthNumber(today);
  if (bought === null || now === null) return 'in_use';
  if (bought > now) return 'coming';
  const months = Number(asset.depreciation_months) || 0;
  return months > 0 && now >= bought + months ? 'worn_out' : 'in_use';
}

/**
 * Calculates monthly depreciation using straight-line method
 */
export function calculateMonthlyDepreciation(
  totalInvestmentCents: number,
  depreciationMonths: number
): number {
  if (depreciationMonths <= 0) {
    throw new Error('Depreciation months must be positive');
  }
  return Math.round(totalInvestmentCents / depreciationMonths);
}

/**
 * Monthly depreciation of all the assets of a clinic. An asset without a price or
 * without a useful life adds nothing, it is never charged whole every month. One that is still
 * to be bought adds from the month of its purchase. One that is past its useful life goes on
 * adding: that is the money for the next one.
 */
export function calculateTotalMonthlyDepreciation(
  assets: DepreciableAsset[],
  today: string = toClinicDateISO()
): number {
  return assets.reduce((total, asset) => {
    const priceCents = Number(asset.purchase_price_cents) || 0;
    const months = Number(asset.depreciation_months) || 0;
    if (priceCents <= 0 || months <= 0 || assetStage(asset, today) === 'coming') return total;
    return total + calculateMonthlyDepreciation(priceCents, months);
  }, 0);
}

/**
 * Calculates accumulated depreciation up to a specific month
 */
export function calculateAccumulatedDepreciation(
  monthlyDepreciationCents: number,
  currentMonth: number
): number {
  if (currentMonth < 0) {
    throw new Error('Current month cannot be negative');
  }
  return monthlyDepreciationCents * currentMonth;
}

/**
 * Calculates remaining book value
 */
export function calculateBookValue(
  totalInvestmentCents: number,
  accumulatedDepreciationCents: number
): number {
  const bookValue = totalInvestmentCents - accumulatedDepreciationCents;
  return Math.max(0, bookValue); // Book value cannot be negative
}

/**
 * Calculates depreciation schedule for all months
 */
export function calculateDepreciationSchedule(
  params: DepreciationParams
): Array<{
  month: number;
  monthlyDepreciationCents: number;
  accumulatedDepreciationCents: number;
  bookValueCents: number;
}> {
  const monthlyDepreciation = calculateMonthlyDepreciation(
    params.totalInvestmentCents,
    params.depreciationMonths
  );
  
  const schedule = [];
  
  for (let month = 1; month <= params.depreciationMonths; month++) {
    const accumulatedDepreciation = calculateAccumulatedDepreciation(
      monthlyDepreciation,
      month
    );
    
    const bookValue = calculateBookValue(
      params.totalInvestmentCents,
      accumulatedDepreciation
    );
    
    schedule.push({
      month,
      monthlyDepreciationCents: monthlyDepreciation,
      accumulatedDepreciationCents: accumulatedDepreciation,
      bookValueCents: bookValue,
    });
  }
  
  return schedule;
}