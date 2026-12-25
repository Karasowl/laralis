import { NextResponse } from 'next/server';
import { getTranslations } from 'next-intl/server';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { withPermission } from '@/lib/middleware/with-permission';
import type { ApiResponse } from '@/lib/types';
import { getConvexDocumentByLegacyId, listConvexDocumentsByClinic } from '@/lib/convex/server';
import { shouldReturnConvexData } from '@/lib/data-backend';
import { normalizeAssetRecord, summarizeAssets, type AssetsSummary, type ImportedRecord } from '../asset-record';

export const dynamic = 'force-dynamic'

async function getStoredAssets(clinicId: string): Promise<ImportedRecord[]> {
  if (shouldReturnConvexData('assets')) {
    return await listConvexDocumentsByClinic('assets', clinicId) as ImportedRecord[];
  }

  const { data, error } = await supabaseAdmin
    .from('assets')
    .select('purchase_price_cents, depreciation_months')
    .eq('clinic_id', clinicId);
  if (error) throw new Error(error.message);
  return data || [];
}

/** Somebody said so in the guide of the initial setup, which then does not ask for the first asset */
async function ownsNoEquipment(clinicId: string): Promise<boolean> {
  if (!shouldReturnConvexData('assets')) return false;
  return Boolean((await getConvexDocumentByLegacyId('clinics', clinicId))?.no_own_equipment);
}

export const GET = withPermission(
  'assets.view',
  async (_request, { clinicId }): Promise<NextResponse<ApiResponse<AssetsSummary & { no_own_equipment: boolean }>>> => {
    try {
      const assets = await getStoredAssets(clinicId);
      const no_own_equipment = assets.length === 0 && (await ownsNoEquipment(clinicId));
      return NextResponse.json({ data: { ...summarizeAssets(assets.map(normalizeAssetRecord)), no_own_equipment } });
    } catch (error) {
      console.error('Unexpected error in GET /api/assets/summary:', error);
      const message = (await getTranslations('assets.messages'))('loadError');
      return NextResponse.json({ error: message, message }, { status: 500 });
    }
  }
);
