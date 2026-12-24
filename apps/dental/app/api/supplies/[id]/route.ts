import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { cookies } from 'next/headers';
import { getTranslations } from 'next-intl/server';
import { resolveClinicContext } from '@/lib/clinic';
import { readJson } from '@/lib/validation';
import { forbiddenIfMissingPermission } from '@/lib/permissions';
import { sendLowStockAlertPush } from '@/lib/notifications/product-push';
import { patchConvexDocumentByLegacyId, deleteConvexDocumentByLegacyId } from '@/lib/convex/server';
import { shouldReturnConvexData, shouldUseConvexOnlyWritePath, shouldWriteConvexData } from '@/lib/data-backend';
import { noticeLowStock } from '../low-stock-notice';
import { readSupplyInput, refuse } from '../supply-input';
import { findSupply, isSupplyNameTaken, servicesUsingSupply, updateSupply } from '../supply-store';

export const dynamic = 'force-dynamic'

// A longer list of services does not fit in the notice
const NAMES_IN_NOTICE = 5;

interface RouteParams {
  params: {
    id: string;
  };
}

export async function GET(
  request: NextRequest, 
  { params }: RouteParams
): Promise<NextResponse> {
  try {
    const cookieStore = cookies();
    const clinicContext = await resolveClinicContext({ cookieStore });
    if ('error' in clinicContext) {
      return NextResponse.json({ error: clinicContext.error.message }, { status: clinicContext.error.status });
    }
    const { clinicId, userId } = clinicContext;
    const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'supplies.view');
    if (forbidden) return forbidden;

    if (shouldReturnConvexData('supplies')) {
      const supply = await findSupply(params.id, clinicId);
      if (!supply) return refuse((await getTranslations('supplies.errors'))('not_found'), 404);
      return NextResponse.json({ data: supply });
    }

    const { data, error } = await supabaseAdmin
      .from('supplies')
      .select('*')
      .eq('id', params.id)
      .eq('clinic_id', clinicId)
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        return NextResponse.json(
          { error: 'Supply not found' },
          { status: 404 }
        );
      }
      
      console.error('Error fetching supply:', error);
      return NextResponse.json(
        { error: 'Failed to fetch supply', message: error.message },
        { status: 500 }
      );
    }

    // Agregar campo calculado
    const supplyWithCostPerPortion = {
      ...data,
      cost_per_portion_cents: data.portions > 0 ? Math.round(data.price_cents / data.portions) : 0
    };

    return NextResponse.json({ data: supplyWithCostPerPortion });
  } catch (error) {
    console.error('Unexpected error in GET /api/supplies/[id]:', error);
    return refuse((await getTranslations('supplies.errors'))('unexpected'), 500);
  }
}

export async function PUT(
  request: NextRequest, 
  { params }: RouteParams
): Promise<NextResponse> {
  try {
    const bodyResult = await readJson(request);
    if ('error' in bodyResult) {
      return bodyResult.error;
    }
    const body = bodyResult.data as Record<string, any>;

    const cookieStore = cookies();
    // The cookie may be the one of another open tab
    const clinicContext = await resolveClinicContext({ requestedClinicId: body?.clinic_id, cookieStore });
    if ('error' in clinicContext) {
      return NextResponse.json({ error: clinicContext.error.message }, { status: clinicContext.error.status });
    }
    const { clinicId, userId } = clinicContext;
    const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'supplies.edit');
    if (forbidden) return forbidden;

    const t = await getTranslations();
    const input = readSupplyInput(body);
    if ('problem' in input) return refuse(t(input.problem), 400);

    if (shouldUseConvexOnlyWritePath('supplies')) {
      const current = await findSupply(params.id, clinicId);
      if (!current) return refuse(t('supplies.errors.not_found'), 404);
      if (await isSupplyNameTaken(clinicId, input.data.name, current)) return refuse(t('supplies.errors.duplicate'), 409);
      const data = await updateSupply(params.id, current, input.data);
      if (data.stock_quantity !== current.stock_quantity || data.min_stock_alert !== current.min_stock_alert) {
        await noticeLowStock(request, clinicId, data);
      }
      return NextResponse.json({ data });
    }

    const { name, category, presentation, price_cents, portions, stock_quantity, min_stock_alert } = input.data;

    // Verificar que el supply pertenece a la clínica
    const { data: existingSupply } = await supabaseAdmin
      .from('supplies')
      .select('clinic_id')
      .eq('id', params.id)
      .single();

    if (!existingSupply || existingSupply.clinic_id !== clinicId) {
      return NextResponse.json(
        { error: 'Supply not found or access denied' },
        { status: 404 }
      );
    }

    // Validate no duplicate name (case-insensitive) within the same clinic, excluding current id
    if (name) {
      const { data: existingSameName } = await supabaseAdmin
        .from('supplies')
        .select('id')
        .eq('clinic_id', clinicId)
        .ilike('name', name.trim())
        .limit(1);
      if (existingSameName && existingSameName.length > 0 && existingSameName[0].id !== params.id) {
        return NextResponse.json(
          { error: 'Duplicate name', message: 'Ya existe un insumo con ese nombre en esta clínica.' },
          { status: 409 }
        );
      }
    }

    // Build update object, only include inventory fields if provided
    const updateData: Record<string, unknown> = {
      name,
      category,
      presentation,
      price_cents,
      portions,
      updated_at: new Date().toISOString()
    };

    if (stock_quantity !== undefined) {
      updateData.stock_quantity = stock_quantity;
    }
    if (min_stock_alert !== undefined) {
      updateData.min_stock_alert = min_stock_alert;
    }

    const { data, error } = await supabaseAdmin
      .from('supplies')
      .update(updateData)
      .eq('id', params.id)
      .eq('clinic_id', clinicId)
      .select()
      .single();

    if (error) {
      console.error('Error updating supply:', error);
      return NextResponse.json(
        { error: 'Failed to update supply', message: error.message },
        { status: 500 }
      );
    }

    // Agregar campo calculado
    const supplyWithCostPerPortion = {
      ...data,
      cost_per_portion_cents: Math.round(data.price_cents / data.portions)
    };

    if (stock_quantity !== undefined || min_stock_alert !== undefined) {
      try {
        await sendLowStockAlertPush(request, clinicId, supplyWithCostPerPortion);
      } catch (pushError) {
        console.warn('[supplies PUT] Failed to send low stock push notification:', pushError);
      }
    }

    if (shouldWriteConvexData('supplies')) {
      try {
        await patchConvexDocumentByLegacyId('supplies', params.id, data as Record<string, unknown>);
      } catch (convexError) {
        console.error('[supplies PUT] Convex dual-write failed:', convexError);
      }
    }

    return NextResponse.json({ 
      data: supplyWithCostPerPortion,
      message: 'Supply updated successfully'
    });

  } catch (error) {
    console.error('Unexpected error in PUT /api/supplies/[id]:', error);
    return refuse((await getTranslations('supplies.errors'))('unexpected'), 500);
  }
}

export async function DELETE(
  request: NextRequest, 
  { params }: RouteParams
): Promise<NextResponse> {
  try {
    const cookieStore = cookies();
    const requestedClinicId = new URL(request.url).searchParams.get('clinicId');
    const clinicContext = await resolveClinicContext({ requestedClinicId, cookieStore });
    if ('error' in clinicContext) {
      return NextResponse.json({ error: clinicContext.error.message }, { status: clinicContext.error.status });
    }
    const { clinicId, userId } = clinicContext;
    const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'supplies.delete');
    if (forbidden) return forbidden;

    if (shouldUseConvexOnlyWritePath('supplies')) {
      const t = await getTranslations('supplies.errors');
      if (!(await findSupply(params.id, clinicId))) return refuse(t('not_found'), 404);

      const services = await servicesUsingSupply(clinicId, params.id);
      if (services.length > 0) {
        const message = t('in_use', {
          count: services.length,
          names: services.slice(0, NAMES_IN_NOTICE).join(', '),
          rest: Math.max(0, services.length - NAMES_IN_NOTICE),
        });
        return NextResponse.json({ error: 'supply_in_use', message }, { status: 409 });
      }

      await deleteConvexDocumentByLegacyId('supplies', params.id);
      return NextResponse.json({ data: null });
    }

    // Verificar que el supply pertenece a la clínica
    const { data: existingSupply } = await supabaseAdmin
      .from('supplies')
      .select('clinic_id')
      .eq('id', params.id)
      .single();

    if (!existingSupply || existingSupply.clinic_id !== clinicId) {
      return NextResponse.json(
        { error: 'Supply not found or access denied' },
        { status: 404 }
      );
    }

    const { data: usage, error: usageError } = await supabaseAdmin
      .from('service_supplies')
      .select(`
        service_id,
        services:services!service_supplies_service_id_fkey (name)
      `)
      .eq('supply_id', params.id)
      .limit(5)

    if (usageError) {
      console.error('[supplies DELETE] Failed to check service dependencies:', usageError)
    } else if (usage && usage.length > 0) {
      const serviceNames = usage
        .map((row: any) => row.services?.name)
        .filter(Boolean)
      const nameList = serviceNames.slice(0, 3).join(', ')
      const moreCount = Math.max(0, serviceNames.length - 3)
      const message = serviceNames.length > 0
        ? `No puedes eliminar este insumo porque forma parte de ${serviceNames.length} servicio(s): ${nameList}${moreCount > 0 ? ` y ${moreCount} más` : ''}. Elimina primero el insumo de esos servicios.`
        : 'No puedes eliminar este insumo porque forma parte de uno o más servicios activos. Elimina primero el insumo de esos servicios.'
      return NextResponse.json(
        { error: 'supply_in_use', message },
        { status: 409 }
      )
    }

    const { error } = await supabaseAdmin
      .from('supplies')
      .delete()
      .eq('id', params.id)
      .eq('clinic_id', clinicId);

    if (error) {
      console.error('Error deleting supply:', error);
      return NextResponse.json(
        { error: 'Failed to delete supply', message: error.message },
        { status: 500 }
      );
    }

    if (shouldWriteConvexData('supplies')) {
      try {
        await deleteConvexDocumentByLegacyId('supplies', params.id);
      } catch (convexError) {
        console.error('[supplies DELETE] Convex dual-write failed:', convexError);
      }
    }

    return NextResponse.json({ 
      data: null,
      message: 'Supply deleted successfully'
    });

  } catch (error) {
    console.error('Unexpected error in DELETE /api/supplies/[id]:', error);
    return refuse((await getTranslations('supplies.errors'))('unexpected'), 500);
  }
}
