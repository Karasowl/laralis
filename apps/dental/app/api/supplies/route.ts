import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { cookies } from 'next/headers';
import { z } from 'zod';
import { getTranslations } from 'next-intl/server';
import { clinicError, isAnotherClinic, permissionError } from '@/app/api/assets/clinic-error';
import { resolveClinicContext } from '@/lib/clinic';
import { readJson } from '@/lib/validation';
import { forbiddenIfMissingPermission } from '@/lib/permissions';
import { sendLowStockAlertPush } from '@/lib/notifications/product-push';
import { upsertConvexDocumentByLegacyId } from '@/lib/convex/server';
import { shouldReturnConvexData, shouldUseConvexOnlyWritePath, shouldWriteConvexData } from '@/lib/data-backend';
import { noticeLowStock } from './low-stock-notice';
import { readSupplyInput, refuse } from './supply-input';
import { createSupply, findSupply, isSupplyNameTaken, listSupplies } from './supply-store';

export const dynamic = 'force-dynamic'

async function mirrorSupplyToConvex(supply: Record<string, unknown>) {
  const id = supply.id;
  if (typeof id !== 'string') return;
  await upsertConvexDocumentByLegacyId('supplies', id, supply);
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const { searchParams } = new URL(request.url);
    const page = parseInt(searchParams.get('page') || '1');
    const limitParam = searchParams.get('limit');
    // Default to no limit (or very high limit) to show all supplies in dropdowns
    // Only apply pagination if explicitly requested
    const limit = limitParam ? parseInt(limitParam) : 10000;
    const category = searchParams.get('category');
    const search = searchParams.get('search');

    const cookieStore = cookies();
    const clinicContext = await resolveClinicContext({ requestedClinicId: searchParams.get('clinicId'), cookieStore });
    if ('error' in clinicContext) {
      return clinicError(clinicContext.error);
    }
    const { clinicId, userId } = clinicContext;
    const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'supplies.view');
    if (forbidden) return permissionError();

    if (shouldReturnConvexData('supplies')) {
      const data = await listSupplies(clinicId, { category, search, page, limit: limitParam ? limit : undefined });
      return NextResponse.json({ data });
    }

    let query = supabaseAdmin
      .from('supplies')
      .select('*')
      .eq('clinic_id', clinicId)
      .order('name', { ascending: true });

    // Apply filters
    if (category) {
      query = query.eq('category', category);
    }

    if (search) {
      query = query.ilike('name', `%${search}%`);
    }

    // Apply pagination only if limit is explicitly provided
    if (limitParam) {
      const from = (page - 1) * limit;
      const to = from + limit - 1;
      query = query.range(from, to);
    }

    const { data, error } = await query;

    if (error) {
      console.error('Error fetching supplies:', error);
      return NextResponse.json(
        { error: 'Failed to fetch supplies', message: error.message },
        { status: 500 }
      );
    }

    // Add calculated cost_per_portion_cents field
    const suppliesWithCostPerPortion = (data || []).map(supply => ({
      ...supply,
      cost_per_portion_cents: Math.round(supply.price_cents / supply.portions)
    }));

    return NextResponse.json({ data: suppliesWithCostPerPortion });
  } catch (error) {
    console.error('Unexpected error in GET /api/supplies:', error);
    return refuse((await getTranslations('supplies.errors'))('unexpected'), 500);
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const bodyResult = await readJson(request);
    if ('error' in bodyResult) {
      return bodyResult.error;
    }
    const body = bodyResult.data as Record<string, any>;

    const cookieStore = cookies();
    const clinicContext = await resolveClinicContext({ requestedClinicId: body?.clinic_id, cookieStore });
    if ('error' in clinicContext) {
      return clinicError(clinicContext.error);
    }
    const { clinicId, userId } = clinicContext;
    const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'supplies.create');
    if (forbidden || isAnotherClinic(body?.clinic_id, clinicId)) return permissionError();
    
    const t = await getTranslations();
    const input = readSupplyInput(body);
    if ('problem' in input) return refuse(t(input.problem), 400);

    if (shouldUseConvexOnlyWritePath('supplies')) {
      // The screen chooses the id. With a weak signal the answer gets lost and the person saves again
      const sentId = z.string().uuid().safeParse(body.id).data;
      const stored = sentId ? await findSupply(sentId, clinicId) : null;
      if (stored) return NextResponse.json({ data: stored });

      if (await isSupplyNameTaken(clinicId, input.data.name)) return refuse(t('supplies.errors.duplicate'), 409);
      const data = await createSupply(clinicId, input.data, sentId);
      // With no stock yet there is nothing to run out of
      if (data.stock_quantity > 0) await noticeLowStock(request, clinicId, data);
      return NextResponse.json({ data }, { status: 201 });
    }

    const { name, category, presentation, price_cents, portions, stock_quantity = 0, min_stock_alert = 10 } = input.data;
    const clinic_id = clinicId;

    // Prevent duplicate names per clinic (case-insensitive)
    const { data: existingByName, error: dupCheckErr } = await supabaseAdmin
      .from('supplies')
      .select('id, name')
      .eq('clinic_id', clinic_id)
      .ilike('name', name.trim())
      .limit(1);

    if (dupCheckErr) {
      console.error('Error checking duplicate supply name:', dupCheckErr)
    }

    if (existingByName && existingByName.length > 0) {
      return NextResponse.json(
        { error: 'Duplicate name', message: 'Ya existe un insumo con ese nombre en esta clínica.' },
        { status: 409 }
      )
    }

    const { data, error } = await supabaseAdmin
      .from('supplies')
      .insert({
        clinic_id,
        name,
        category,
        presentation,
        price_cents,
        portions,
        stock_quantity,
        min_stock_alert
      })
      .select()
      .single();

    if (error) {
      console.error('Error creating supply:', error);
      return NextResponse.json(
        { error: 'Failed to create supply', message: error.message },
        { status: 500 }
      );
    }

    // Add calculated cost_per_portion_cents field
    const supplyWithCostPerPortion = {
      ...data,
      cost_per_portion_cents: Math.round(data.price_cents / data.portions)
    };

    if (shouldWriteConvexData('supplies')) {
      try {
        await mirrorSupplyToConvex(data as Record<string, unknown>);
      } catch (convexError) {
        console.error('[supplies POST] Convex dual-write failed:', convexError);
      }
    }

    try {
      await sendLowStockAlertPush(request, clinicId, supplyWithCostPerPortion);
    } catch (pushError) {
      console.warn('[supplies POST] Failed to send low stock push notification:', pushError);
    }

    return NextResponse.json({ 
      data: supplyWithCostPerPortion,
      message: 'Supply created successfully'
    }, { status: 201 });

  } catch (error) {
    console.error('Unexpected error in POST /api/supplies:', error);
    return refuse((await getTranslations('supplies.errors'))('unexpected'), 500);
  }
}
