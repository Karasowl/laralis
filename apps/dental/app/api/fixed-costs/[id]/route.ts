import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { withPermission } from '@/lib/middleware/with-permission';
import { getConvexDocumentByLegacyId, patchConvexDocumentByLegacyId, deleteConvexDocumentByLegacyId } from '@/lib/convex/server';
import { defaultStart, withAmountSince } from '@/lib/calc/fixed-costs';
import { shouldReturnConvexData, shouldUseConvexOnlyWritePath, shouldWriteConvexData } from '@/lib/data-backend';
import { zFixedCost } from '@/lib/zod';
import { normalizeFixedCostRecord, type ImportedRecord } from '../fixed-cost-record';
import { clinicMonth, fixedCostError, readFixedCostRequest } from '../fixed-cost-request';

export const dynamic = 'force-dynamic'

async function getFixedCostFromConvex(id: string, clinicId: string) {
  const row = await getConvexDocumentByLegacyId('fixed_costs', id) as ImportedRecord | null;
  return row?.clinic_id === clinicId ? normalizeFixedCostRecord(row) : null;
}

/** Another amount starts this month unless the person says when, so the months before keep the one they had */
function changedAmounts(current: ImportedRecord, amountCents?: number, effectiveFrom?: string | null) {
  if (amountCents === undefined && effectiveFrom === undefined) return {};
  const amount = amountCents ?? current.amount_cents;
  const from = effectiveFrom === undefined ? defaultStart(current, amount, clinicMonth()) : effectiveFrom;
  return withAmountSince(current, amount, from);
}

export const GET = withPermission(
  'fixed_costs.view',
  async (request, context): Promise<NextResponse> => {
    try {
      const fixedCostId = request.nextUrl.pathname.split('/').pop();
      if (!fixedCostId) return fixedCostError('fixedCosts.messages.notFound', 400);

      if (shouldReturnConvexData('fixed_costs')) {
        const data = await getFixedCostFromConvex(fixedCostId, context.clinicId);
        if (!data) return fixedCostError('fixedCosts.messages.notFound', 404);
        return NextResponse.json({ data });
      }

      const { data, error } = await supabaseAdmin
        .from('fixed_costs')
        .select('*')
        .eq('id', fixedCostId)
        .eq('clinic_id', context.clinicId)
        .single();

      if (error) {
        if (error.code === 'PGRST116') return fixedCostError('fixedCosts.messages.notFound', 404);
        console.error('Error fetching fixed cost:', error);
        return fixedCostError('fixedCosts.messages.loadError', 500);
      }

      return NextResponse.json({ data });
    } catch (error) {
      console.error('Unexpected error in GET /api/fixed-costs/[id]:', error);
      return fixedCostError('fixedCosts.messages.loadError', 500);
    }
  }
);

export async function PUT(request: NextRequest): Promise<NextResponse> {
  try {
    const fixedCostId = request.nextUrl.pathname.split('/').pop();
    if (!fixedCostId) return fixedCostError('fixedCosts.messages.notFound', 400);

    const received = await readFixedCostRequest(request, 'fixed_costs.edit', zFixedCost.partial());
    if ('response' in received) return received.response as NextResponse;
    const { clinicId, cost, payment, effectiveFrom } = received;

    if (shouldUseConvexOnlyWritePath('fixed_costs')) {
      const current = await getFixedCostFromConvex(fixedCostId, clinicId);
      if (!current) return fixedCostError('fixedCosts.messages.notFound', 404);

      const patch = {
        ...cost,
        ...payment,
        ...changedAmounts(current, cost.amount_cents, effectiveFrom),
        updated_at: new Date().toISOString(),
      };
      await patchConvexDocumentByLegacyId('fixed_costs', fixedCostId, patch);
      return NextResponse.json({
        data: { ...current, ...patch },
        message: 'Fixed cost updated successfully',
      });
    }

    const { data, error } = await supabaseAdmin
      .from('fixed_costs')
      .update(cost)
      .eq('id', fixedCostId)
      .eq('clinic_id', clinicId)
      .select()
      .single();

    if (error) {
      if (error.code === 'PGRST116') return fixedCostError('fixedCosts.messages.notFound', 404);
      console.error('Error updating fixed cost:', error);
      return fixedCostError('fixedCosts.messages.saveError', 500);
    }

    if (data && shouldWriteConvexData('fixed_costs')) {
      try {
        await patchConvexDocumentByLegacyId('fixed_costs', fixedCostId, data as Record<string, unknown>);
      } catch (convexError) {
        console.error('[fixed-costs PUT] Convex dual-write failed:', convexError);
      }
    }

    return NextResponse.json({ data, message: 'Fixed cost updated successfully' });
  } catch (error) {
    console.error('Unexpected error in PUT /api/fixed-costs/[id]:', error);
    return fixedCostError('fixedCosts.messages.saveError', 500);
  }
}

export const DELETE = withPermission(
  'fixed_costs.delete',
  async (request, context): Promise<NextResponse> => {
    try {
      const fixedCostId = request.nextUrl.pathname.split('/').pop();
      if (!fixedCostId) return fixedCostError('fixedCosts.messages.notFound', 400);

      if (shouldUseConvexOnlyWritePath('fixed_costs')) {
        const current = await getFixedCostFromConvex(fixedCostId, context.clinicId);
        if (!current) return fixedCostError('fixedCosts.messages.notFound', 404);

        await deleteConvexDocumentByLegacyId('fixed_costs', fixedCostId);
        return NextResponse.json({
          data: null,
          message: 'Fixed cost deleted successfully',
        });
      }

      const { error } = await supabaseAdmin
        .from('fixed_costs')
        .delete()
        .eq('id', fixedCostId)
        .eq('clinic_id', context.clinicId);

      if (error) {
        console.error('Error deleting fixed cost:', error);
        return fixedCostError('fixedCosts.messages.deleteError', 500);
      }

      if (shouldWriteConvexData('fixed_costs')) {
        try {
          await deleteConvexDocumentByLegacyId('fixed_costs', fixedCostId);
        } catch (convexError) {
          console.error('[fixed-costs DELETE] Convex dual-write failed:', convexError);
        }
      }

      return NextResponse.json({
        data: null,
        message: 'Fixed cost deleted successfully',
      });
    } catch (error) {
      console.error('Unexpected error in DELETE /api/fixed-costs/[id]:', error);
      return fixedCostError('fixedCosts.messages.deleteError', 500);
    }
  }
);
