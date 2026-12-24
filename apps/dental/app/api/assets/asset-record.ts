import { calculateMonthlyDepreciation } from '@/lib/calc/depreciacion';

export type ImportedRecord = Record<string, any>;

export interface AssetsSummary {
  monthly_depreciation_cents: number;
  total_investment_cents: number;
  asset_count: number;
  average_depreciation_months: number;
  minimal_asset_present: boolean;
}

interface AssetFigures {
  purchase_price_cents: number;
  depreciation_months: number;
}

const toNumber = (value: unknown) => Number(value) || 0;

/**
 * An asset as the screens expect it. The ones that were created from an expense have the cost, the
 * useful life and the date under other names. They are only read: the stored row stays as it is.
 */
export function normalizeAssetRecord(row: ImportedRecord): ImportedRecord & AssetFigures {
  const { _id, _creationTime, legacyId, legacyTable, convex_created_at, convex_updated_at, convex_snapshot_source, ...asset } = row;
  const years = asset.useful_life_years ?? asset.depreciation_years;

  return {
    ...asset,
    purchase_price_cents: toNumber(asset.purchase_price_cents ?? asset.acquisition_cost_cents),
    depreciation_months: toNumber(asset.depreciation_months ?? toNumber(years) * 12),
    purchase_date: asset.purchase_date === undefined ? asset.acquisition_date ?? null : asset.purchase_date,
  };
}

/**
 * Figures that an old row only has under other names. An edit stores them, because the treatments and
 * the reports read these names and would count the whole price as the cost of one month.
 */
export function missingFigures(row: ImportedRecord): Partial<AssetFigures> {
  const known = normalizeAssetRecord(row);
  return Object.fromEntries(
    (['purchase_price_cents', 'depreciation_months'] as const)
      .filter((name) => row[name] == null && known[name] > 0)
      .map((name) => [name, known[name]])
  );
}

/** What an asset adds to the fixed costs of the month. Nothing while its price or months are unknown */
export function assetMonthlyDepreciation({ purchase_price_cents, depreciation_months }: AssetFigures): number {
  if (purchase_price_cents <= 0 || depreciation_months <= 0) return 0;
  return calculateMonthlyDepreciation(purchase_price_cents, depreciation_months);
}

export function summarizeAssets(assets: AssetFigures[]): AssetsSummary {
  const sum = (read: (asset: AssetFigures) => number) => assets.reduce((total, asset) => total + read(asset), 0);
  // An unknown life is not a life of zero months
  const withKnownLife = assets.filter((asset) => asset.depreciation_months > 0).length;

  return {
    monthly_depreciation_cents: sum(assetMonthlyDepreciation),
    total_investment_cents: sum((asset) => asset.purchase_price_cents),
    asset_count: assets.length,
    average_depreciation_months: withKnownLife > 0
      ? Math.round(sum((asset) => asset.depreciation_months) / withKnownLife)
      : 0,
    minimal_asset_present: assets.length > 0,
  };
}
