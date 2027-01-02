import { NextRequest, NextResponse } from 'next/server';
import { getTranslations } from 'next-intl/server';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { cookies } from 'next/headers';
import { clinicError, permissionError, unexpectedError } from '@/app/api/assets/clinic-error';
import { hasOwnDiscount } from '@/app/services/components/service-row';
import { mergeRecipe } from '@/components/pricing/recipe';
import { resolveClinicContext } from '@/lib/clinic';
import { readJson } from '@/lib/validation';
import { forbiddenIfMissingPermission } from '@/lib/permissions';
import { getConvexDocumentByLegacyId, listConvexDocumentsByClinic, upsertConvexDocumentByLegacyId, patchConvexDocumentByLegacyId, deleteConvexDocumentByLegacyId } from '@/lib/convex/server';
import { shouldReturnConvexData, shouldUseConvexOnlyWritePath, shouldWriteConvexData } from '@/lib/data-backend';
import type { ImportedRecord } from '../clinic-costs';
import { canSetPrices, pricePermissionError } from '../price-permission';
import { describeInputProblem, discountOrigin, movesPrice, serviceChanges, serviceInputSchema } from '../service-input';
import {
  byId,
  deleteRecipeRows,
  hasUnknownSupply,
  isServiceNameTaken,
  listRecipeRows,
  normalizeConvexRecord,
  replaceRecipe,
} from '../service-store';
import { describeServiceUsage } from '../service-usage';

export const dynamic = 'force-dynamic'

interface RouteParams {
  params: {
    id: string;
  };
}

async function findService(clinicId: string, id: string, fromConvex: boolean): Promise<ImportedRecord | null> {
  if (fromConvex) {
    const service = await getConvexDocumentByLegacyId('services', id) as ImportedRecord | null
    return service?.clinic_id === clinicId ? service : null
  }
  const { data, error } = await supabaseAdmin
    .from('services')
    .select('*')
    .eq('id', id)
    .eq('clinic_id', clinicId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

export async function GET(
  request: NextRequest, 
  { params }: RouteParams
): Promise<NextResponse> {
  try {
    const cookieStore = cookies();
    const clinicContext = await resolveClinicContext({ requestedClinicId: request.nextUrl.searchParams.get('clinicId'), cookieStore });
    if ('error' in clinicContext) {
      return clinicError(clinicContext.error);
    }
    const { clinicId, userId } = clinicContext;
    const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'services.view');
    if (forbidden) return permissionError();

    if (shouldReturnConvexData('services')) {
      const service = await getConvexDocumentByLegacyId('services', params.id) as ImportedRecord | null
      if (!service || service.clinic_id !== clinicId) {
        return NextResponse.json({ error: 'Service not found' }, { status: 404 })
      }

      const [serviceSupplies, supplies] = await Promise.all([
        listRecipeRows(params.id),
        listConvexDocumentsByClinic('supplies', clinicId),
      ])
      const suppliesById = byId(supplies as ImportedRecord[])
      const recipeRows = serviceSupplies.map((row: any) => ({
        ...normalizeConvexRecord(row),
        supplies: normalizeConvexRecord(row.supply_id ? suppliesById.get(String(row.supply_id)) : null),
      }))

      return NextResponse.json({
        data: {
          ...normalizeConvexRecord(service),
          supplies: recipeRows,
        }
      })
    }

    // Get service with its supplies
    const { data: service, error: serviceError } = await supabaseAdmin
      .from('services')
      .select('*')
      .eq('id', params.id)
      .eq('clinic_id', clinicId)
      .single();

    if (serviceError) {
      if (serviceError.code === 'PGRST116') {
        return NextResponse.json(
          { error: 'Service not found' },
          { status: 404 }
        );
      }
      
      console.error('Error fetching service:', serviceError);
      return NextResponse.json(
        { error: 'Failed to fetch service', message: serviceError.message },
        { status: 500 }
      );
    }

    // Get service supplies with supply details (disambiguated relationship)
    const { data: supplies, error: suppliesError } = await supabaseAdmin
      .from('service_supplies')
      .select('*, supplies!service_supplies_supply_id_fkey(*)')
      .eq('service_id', params.id);

    if (suppliesError) {
      console.error('Error fetching service supplies:', suppliesError);
    }

    return NextResponse.json({ 
      data: {
        ...service,
        supplies: supplies || []
      }
    });
  } catch (error) {
    console.error('Unexpected error in GET /api/services/[id]:', error);
    return unexpectedError();
  }
}

export async function PUT(
  request: NextRequest, 
  { params }: RouteParams
): Promise<NextResponse> {
  try {
    const t = await getTranslations();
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
    const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'services.edit');
    if (forbidden) return permissionError();

    const invalid = (message: string) => NextResponse.json({ error: 'Validation failed', message }, { status: 400 });
    const duplicated = () =>
      NextResponse.json({ error: 'duplicate_service_name', message: t('services.errors.duplicate_name') }, { status: 409 });

    const parsed = serviceInputSchema.safeParse(body);
    if (!parsed.success) return invalid(describeInputProblem(t, parsed.error));
    const { name, supplies } = parsed.data;

    const convexOnly = shouldUseConvexOnlyWritePath('services');
    const current = await findService(clinicId, params.id, convexOnly);
    if (!current) {
      return NextResponse.json({ error: 'Service not found', message: t('services.errors.not_found') }, { status: 404 });
    }

    // The service may have been archived or given its own discount since the bulk dialog opened
    if (parsed.data.discount_is_general && (current.is_active === false || hasOwnDiscount(current))) {
      return NextResponse.json({ data: normalizeConvexRecord(current), message: 'Service keeps its current discount' });
    }

    const changes = serviceChanges(current, parsed.data);
    if (typeof changes === 'string') return invalid(t(changes));
    const origin = discountOrigin(parsed.data);
    if (movesPrice(current, { ...changes, ...origin }) && !(await canSetPrices(userId, clinicId))) return pricePermissionError();
    const recipe = supplies && mergeRecipe(supplies);
    const updated_at = new Date().toISOString();

    if (convexOnly) {
      const [taken, unknownSupply] = await Promise.all([
        name !== undefined && name !== current.name && isServiceNameTaken(clinicId, name, params.id),
        recipe && hasUnknownSupply(clinicId, recipe),
      ]);
      if (taken) return duplicated();
      if (unknownSupply) return invalid(t('services.errors.supply_missing'));

      if (recipe && !(await replaceRecipe(clinicId, params.id, recipe, parsed.data.recipe_before))) {
        return NextResponse.json({ error: 'recipe_changed', message: t('services.errors.recipe_changed') }, { status: 409 });
      }
      const columns = { ...changes, ...origin, updated_at };
      await patchConvexDocumentByLegacyId('services', params.id, columns);

      return NextResponse.json({
        data: { ...normalizeConvexRecord(current), ...columns },
        message: 'Service updated successfully'
      });
    }

    // Postgres works price_cents out with a trigger, from original_price_cents and the discount
    const { price_cents, final_price_with_discount_cents, ...columns } = changes;
    const { data, error } = await supabaseAdmin
      .from('services')
      .update({ ...columns, updated_at })
      .eq('id', params.id)
      .eq('clinic_id', clinicId)
      .select()
      .single();

    if (error) {
      if (error.code === '23505') return duplicated();
      if (error.code === '22003') {
        return NextResponse.json({ error: 'numeric_overflow', message: t('services.errors.price') }, { status: 400 });
      }

      console.error('Error updating service:', error);
      return NextResponse.json(
        { error: 'Failed to update service', message: error.message },
        { status: 500 }
      );
    }

    if (recipe) {
      await supabaseAdmin
        .from('service_supplies')
        .delete()
        .eq('service_id', params.id);

      if (recipe.length > 0) {
        const { error: suppliesError } = await supabaseAdmin
          .from('service_supplies')
          .insert(recipe.map((line) => ({ service_id: params.id, ...line })));

        if (suppliesError) {
          console.error('Error updating service supplies:', suppliesError);
        }
      }
    }

    if (data && shouldWriteConvexData('services')) {
      try {
        await upsertConvexDocumentByLegacyId('services', data.id, data as Record<string, unknown>)
      } catch (convexError) {
        console.error('[services PUT] Convex mirror failed:', convexError)
      }
    }

    return NextResponse.json({ 
      data,
      message: 'Service updated successfully'
    });

  } catch (error) {
    console.error('Unexpected error in PUT /api/services/[id]:', error);
    return unexpectedError();
  }
}

export async function DELETE(
  request: NextRequest, 
  { params }: RouteParams
): Promise<NextResponse> {
  try {
    const cookieStore = cookies();
    const clinicContext = await resolveClinicContext({ requestedClinicId: request.nextUrl.searchParams.get('clinicId'), cookieStore });
    if ('error' in clinicContext) {
      return clinicError(clinicContext.error);
    }
    const { clinicId, userId } = clinicContext;
    const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'services.delete');
    if (forbidden) return permissionError();

    const t = await getTranslations();
    const convexOnly = shouldUseConvexOnlyWritePath('services');
    if (!(await findService(clinicId, params.id, convexOnly))) {
      return NextResponse.json({ error: 'Service not found', message: t('services.errors.not_found') }, { status: 404 });
    }

    // If this cannot be checked the service stays: nothing in the database protects its treatments
    const usage = await describeServiceUsage(t, clinicId, params.id);
    if (usage) {
      return NextResponse.json({ error: 'service_in_use', message: usage }, { status: 409 });
    }

    if (convexOnly) {
      // The service goes first: a failure halfway never leaves it on the list without its recipe
      const recipeRows = await listRecipeRows(params.id);
      await deleteConvexDocumentByLegacyId('services', params.id);
      await deleteRecipeRows(recipeRows);

      return NextResponse.json({
        data: null,
        message: 'Service deleted successfully'
      });
    }

    // Hard delete - eliminar físicamente de la base de datos
    // (solo llega aquí si no tiene tratamientos ni tarifas asociadas)
    const { error: deleteError } = await supabaseAdmin
      .from('services')
      .delete()
      .eq('id', params.id)
      .eq('clinic_id', clinicId);

    if (deleteError) {
      console.error('Error deleting service:', deleteError);
      return NextResponse.json(
        { error: 'Failed to delete service', message: deleteError.message },
        { status: 500 }
      );
    }

    if (shouldWriteConvexData('services')) {
      try {
        await deleteRecipeRows(await listRecipeRows(params.id))
        await deleteConvexDocumentByLegacyId('services', params.id)
      } catch (convexError) {
        console.error('[services DELETE] Convex mirror failed:', convexError)
      }
    }

    return NextResponse.json({ 
      data: null,
      message: 'Service deleted successfully'
    });

  } catch (error) {
    console.error('Unexpected error in DELETE /api/services/[id]:', error);
    return unexpectedError();
  }
}
