import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { withPermission } from '@/lib/middleware/with-permission';
import {
  deleteConvexDocumentByLegacyId,
  getConvexDocumentByLegacyId,
  listConvexDocumentsByClinic,
  patchConvexDocumentByLegacyId,
} from '@/lib/convex/server';
import { shouldUseConvexOnlyWritePath, shouldWriteConvexData } from '@/lib/data-backend';
import { zAsset } from '@/lib/zod';
import { missingFigures, normalizeAssetRecord, type ImportedRecord } from '../asset-record';
import { assetError, readAssetRequest } from '../asset-request';

export const dynamic = 'force-dynamic'

async function getAssetFromConvex(id: string, clinicId: string) {
  const row = await getConvexDocumentByLegacyId('assets', id) as ImportedRecord | null;
  return row?.clinic_id === clinicId ? row : null;
}

/**
 * The money was spent, so the expense that bought the asset stays, without a link to what is gone.
 * It keeps saying that it bought equipment, or its whole price would enter the plan of its month.
 */
async function removeFromExpenses(assetId: string, clinicId: string) {
  const expenses = await listConvexDocumentsByClinic('expenses', clinicId) as ImportedRecord[];
  const changes = { related_asset_id: null, bought_asset: true, updated_at: new Date().toISOString() };
  await Promise.all(expenses
    .filter((expense) => expense.related_asset_id === assetId)
    .map((expense) => patchConvexDocumentByLegacyId('expenses', String(expense.id ?? expense.legacyId), changes)));
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  try {
    const assetId = request.nextUrl.pathname.split('/').pop();
    if (!assetId) return assetError('assets.messages.notFound', 400);

    const received = await readAssetRequest(request, 'assets.edit', zAsset.partial());
    if ('response' in received) return received.response as NextResponse;
    const { clinicId, asset } = received;
    const changes: Record<string, unknown> = { ...asset };
    if (asset.depreciation_months) changes.depreciation_years = asset.depreciation_months / 12;

    if (shouldUseConvexOnlyWritePath('assets')) {
      const current = await getAssetFromConvex(assetId, clinicId);
      if (!current) return assetError('assets.messages.notFound', 404);

      const patch = { ...missingFigures(current), ...changes, updated_at: new Date().toISOString() };
      await patchConvexDocumentByLegacyId('assets', assetId, patch);
      return NextResponse.json({
        data: normalizeAssetRecord({ ...current, ...patch }),
        message: 'Asset updated successfully',
      });
    }

    const { data, error } = await supabaseAdmin
      .from('assets')
      .update(changes)
      .eq('id', assetId)
      .eq('clinic_id', clinicId)
      .select()
      .single();

    if (error) {
      console.error('Error updating asset:', error);
      return assetError('assets.messages.saveError', 500);
    }

    if (!data) return assetError('assets.messages.notFound', 404);

    if (shouldWriteConvexData('assets')) {
      try {
        await patchConvexDocumentByLegacyId('assets', assetId, data as Record<string, unknown>);
      } catch (convexError) {
        console.error('[assets PUT] Convex dual-write failed:', convexError);
      }
    }

    return NextResponse.json({ data, message: 'Asset updated successfully' });
  } catch (error) {
    console.error('Unexpected error in PUT /api/assets/[id]:', error);
    return assetError('assets.messages.saveError', 500);
  }
}

export const DELETE = withPermission(
  'assets.delete',
  async (request, context): Promise<NextResponse> => {
    try {
      const assetId = request.nextUrl.pathname.split('/').pop();
      if (!assetId) return assetError('assets.messages.notFound', 400);

      if (shouldUseConvexOnlyWritePath('assets')) {
        const current = await getAssetFromConvex(assetId, context.clinicId);
        if (!current) return assetError('assets.messages.notFound', 404);

        // First, so deleting again finishes what a lost connection left halfway
        await removeFromExpenses(assetId, context.clinicId);
        await deleteConvexDocumentByLegacyId('assets', assetId);
        return NextResponse.json({ data: null, message: 'Asset deleted successfully' });
      }

      const { error } = await supabaseAdmin
        .from('assets')
        .delete()
        .eq('id', assetId)
        .eq('clinic_id', context.clinicId);

      if (error) {
        console.error('Error deleting asset:', error);
        return assetError('assets.messages.deleteError', 500);
      }

      if (shouldWriteConvexData('assets')) {
        try {
          await deleteConvexDocumentByLegacyId('assets', assetId);
        } catch (convexError) {
          console.error('[assets DELETE] Convex dual-write failed:', convexError);
        }
      }

      return NextResponse.json({ data: null, message: 'Asset deleted successfully' });
    } catch (error) {
      console.error('Unexpected error in DELETE /api/assets/[id]:', error);
      return assetError('assets.messages.deleteError', 500);
    }
  }
);
