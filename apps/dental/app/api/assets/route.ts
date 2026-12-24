import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { withPermission } from '@/lib/middleware/with-permission';
import { listConvexDocumentsByClinic, upsertConvexDocumentByLegacyId } from '@/lib/convex/server';
import { shouldReturnConvexData, shouldUseConvexOnlyWritePath, shouldWriteConvexData } from '@/lib/data-backend';
import { zAsset } from '@/lib/zod';
import { normalizeAssetRecord, type ImportedRecord } from './asset-record';
import { assetError, readAssetRequest } from './asset-request';
import { resolveSentId } from './sent-id';

export const dynamic = 'force-dynamic'

const DEFAULT_PAGE_SIZE = 50;

async function getAssetsFromConvex(clinicId: string, searchParams: URLSearchParams) {
  const search = searchParams.get('search')?.trim().toLowerCase();
  let rows = await listConvexDocumentsByClinic('assets', clinicId) as ImportedRecord[];

  if (search) {
    rows = rows.filter((row) => String(row.name || '').toLowerCase().includes(search));
  }

  rows = rows.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));

  // The screens add up what they receive, so the list is only cut when the caller asks for pages
  if (searchParams.has('limit') || searchParams.has('page')) {
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
    const limit = Math.max(1, parseInt(searchParams.get('limit') || '', 10) || DEFAULT_PAGE_SIZE);
    rows = rows.slice((page - 1) * limit, page * limit);
  }
  return rows.map(normalizeAssetRecord);
}

async function createAssetInConvex(id: string, row: Record<string, unknown>) {
  const now = new Date().toISOString();
  const document = {
    ...row,
    // Defaults that the database no longer sets. The initial setup and the export need them.
    is_active: true,
    disposal_value_cents: null,
    id,
    created_at: now,
    updated_at: now,
  };

  await upsertConvexDocumentByLegacyId('assets', id, document);
  return document;
}

async function mirrorAssetToConvex(row: Record<string, unknown>) {
  const id = row.id;
  if (typeof id !== 'string') return;
  await upsertConvexDocumentByLegacyId('assets', id, row);
}

export const GET = withPermission(
  'assets.view',
  async (request, context): Promise<NextResponse> => {
    try {
      const searchParams = request.nextUrl.searchParams;
      const { clinicId } = context;

      if (shouldReturnConvexData('assets')) {
        return NextResponse.json({ data: await getAssetsFromConvex(clinicId, searchParams) });
      }

      const page = parseInt(searchParams.get('page') || '1', 10);
      const limit = parseInt(searchParams.get('limit') || String(DEFAULT_PAGE_SIZE), 10);
      const search = searchParams.get('search');

      let query = supabaseAdmin
        .from('assets')
        .select('*')
        .eq('clinic_id', clinicId)
        .order('created_at', { ascending: false });

      if (search) {
        query = query.ilike('name', `%${search}%`);
      }

      const from = (page - 1) * limit;
      const to = from + limit - 1;
      query = query.range(from, to);

      const { data, error } = await query;

      if (error) {
        console.error('Error fetching assets:', error);
        return assetError('assets.messages.loadError', 500);
      }

      return NextResponse.json({ data: data || [] });
    } catch (error) {
      console.error('Unexpected error in GET /api/assets:', error);
      return assetError('assets.messages.loadError', 500);
    }
  }
);

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const received = await readAssetRequest(request, 'assets.create', zAsset);
    if ('response' in received) return received.response as NextResponse;

    const { depreciation_months, ...rest } = received.asset;
    const depreciation_years = depreciation_months / 12;

    if (shouldUseConvexOnlyWritePath('assets')) {
      const { id, stored } = await resolveSentId('assets', received.sentId, received.clinicId);
      if (stored) return NextResponse.json({ data: normalizeAssetRecord(stored) });

      const data = await createAssetInConvex(id, { ...rest, depreciation_months, depreciation_years });
      return NextResponse.json({ data, message: 'Asset created successfully' }, { status: 201 });
    }

    const { data, error } = await supabaseAdmin
      .from('assets')
      .insert({ ...rest, depreciation_years })
      .select()
      .single();

    if (error) {
      console.error('Error creating asset:', error);
      return assetError('assets.messages.saveError', 500);
    }

    if (data && shouldWriteConvexData('assets')) {
      try {
        await mirrorAssetToConvex(data as Record<string, unknown>);
      } catch (convexError) {
        console.error('[assets POST] Convex dual-write failed:', convexError);
      }
    }

    return NextResponse.json({ data, message: 'Asset created successfully' }, { status: 201 });
  } catch (error) {
    console.error('Unexpected error in POST /api/assets:', error);
    return assetError('assets.messages.saveError', 500);
  }
}
