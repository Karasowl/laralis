import { NextRequest, NextResponse } from 'next/server';
import { resolveSentId } from '@/app/api/assets/sent-id';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { withPermission } from '@/lib/middleware/with-permission';
import { listConvexDocumentsByClinic, upsertConvexDocumentByLegacyId } from '@/lib/convex/server';
import { shouldReturnConvexData, shouldUseConvexOnlyWritePath, shouldWriteConvexData } from '@/lib/data-backend';
import { zFixedCost } from '@/lib/zod';
import { normalizeFixedCostRecord, type ImportedRecord } from './fixed-cost-record';
import { fixedCostError, readFixedCostRequest } from './fixed-cost-request';

export const dynamic = 'force-dynamic'

const DEFAULT_PAGE_SIZE = 50;

async function getFixedCostsFromConvex(clinicId: string, searchParams: URLSearchParams) {
  const category = searchParams.get('category');
  let rows = await listConvexDocumentsByClinic('fixed_costs', clinicId) as ImportedRecord[];

  if (category) {
    rows = rows.filter((row) => row.category === category);
  }

  rows = rows.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));

  // The screens add up what they receive, so the list is only cut when the caller asks for pages
  if (searchParams.has('limit') || searchParams.has('page')) {
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
    const limit = Math.max(1, parseInt(searchParams.get('limit') || '', 10) || DEFAULT_PAGE_SIZE);
    rows = rows.slice((page - 1) * limit, page * limit);
  }
  return rows.map(normalizeFixedCostRecord);
}

async function createFixedCostInConvex(id: string, row: Record<string, unknown>) {
  const now = new Date().toISOString();
  const document = {
    ...row,
    // Default that the database no longer sets. The initial setup looks for active costs.
    is_active: true,
    id,
    created_at: now,
    updated_at: now,
  };

  await upsertConvexDocumentByLegacyId('fixed_costs', id, document);
  return document;
}

async function mirrorFixedCostToConvex(row: Record<string, unknown>) {
  const id = row.id;
  if (typeof id !== 'string') return;
  await upsertConvexDocumentByLegacyId('fixed_costs', id, row);
}

export const GET = withPermission(
  'fixed_costs.view',
  async (request, context): Promise<NextResponse> => {
    try {
      const searchParams = request.nextUrl.searchParams;
      const { clinicId } = context;

      if (shouldReturnConvexData('fixed_costs')) {
        return NextResponse.json({ data: await getFixedCostsFromConvex(clinicId, searchParams) });
      }

      const page = parseInt(searchParams.get('page') || '1', 10);
      const limit = parseInt(searchParams.get('limit') || String(DEFAULT_PAGE_SIZE), 10);
      const category = searchParams.get('category');

      let query = supabaseAdmin
        .from('fixed_costs')
        .select('*')
        .eq('clinic_id', clinicId)
        .order('created_at', { ascending: false });

      if (category) {
        query = query.eq('category', category);
      }

      const from = (page - 1) * limit;
      const to = from + limit - 1;
      query = query.range(from, to);

      const { data, error } = await query;

      if (error) {
        console.error('Error fetching fixed costs:', error);
        return fixedCostError('fixedCosts.messages.loadError', 500);
      }

      return NextResponse.json({ data: data || [] });
    } catch (error) {
      console.error('Unexpected error in GET /api/fixed-costs:', error);
      return fixedCostError('fixedCosts.messages.loadError', 500);
    }
  }
);

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const received = await readFixedCostRequest(request, 'fixed_costs.create', zFixedCost);
    if ('response' in received) return received.response as NextResponse;
    const row = { clinic_id: received.clinicId, ...received.cost };

    if (shouldUseConvexOnlyWritePath('fixed_costs')) {
      const { id, stored } = await resolveSentId('fixed_costs', received.sentId, received.clinicId);
      if (stored) return NextResponse.json({ data: normalizeFixedCostRecord(stored) });

      const data = await createFixedCostInConvex(id, {
        ...row,
        ...received.payment,
        effective_from: received.effectiveFrom ?? null,
        previous_amounts: [],
      });
      return NextResponse.json({ data, message: 'Fixed cost created successfully' }, { status: 201 });
    }

    const { data, error } = await supabaseAdmin
      .from('fixed_costs')
      .insert(row)
      .select()
      .single();

    if (error) {
      console.error('Error creating fixed cost:', error);
      return fixedCostError('fixedCosts.messages.saveError', 500);
    }

    if (data && shouldWriteConvexData('fixed_costs')) {
      try {
        await mirrorFixedCostToConvex(data as Record<string, unknown>);
      } catch (convexError) {
        console.error('[fixed-costs POST] Convex dual-write failed:', convexError);
      }
    }

    return NextResponse.json({ data, message: 'Fixed cost created successfully' }, { status: 201 });
  } catch (error) {
    console.error('Unexpected error in POST /api/fixed-costs:', error);
    return fixedCostError('fixedCosts.messages.saveError', 500);
  }
}
