import { NextRequest, NextResponse } from 'next/server';
import { getTranslations } from 'next-intl/server';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { cookies } from 'next/headers';
import { clinicError, isAnotherClinic, permissionError, unexpectedError } from '@/app/api/assets/clinic-error';
import { resolveSentId } from '@/app/api/assets/sent-id';
import { resolveClinicContext } from '@/lib/clinic';
import { withRouteContext } from '@/lib/api/route-handler';
import { createRouteLogger } from '@/lib/api/logger';
import { readJsonBody } from '@/lib/api/validation';
import { forbiddenIfMissingPermission } from '@/lib/permissions';
import { upsertConvexDocumentByLegacyId } from '@/lib/convex/server';
import { shouldReturnConvexData, shouldUseConvexOnlyWritePath, shouldWriteConvexData } from '@/lib/data-backend';
import { mergeRecipe, type RecipeEntry } from '@/components/pricing/recipe';
import { isDiscountOverPrice, priceAfterDiscount } from '@/components/pricing/service-price';
import { PROPOSED_MARKUP_PCT, proposedPriceCents } from '@/lib/calc/tarifa';
import { fixedCostPerMinuteCents } from './clinic-costs';
import { canSetPrices, pricePermissionError } from './price-permission';
import {
  describeInputProblem,
  movesPrice,
  newServicePriceCents,
  requestedPriceCents,
  serviceInputSchema,
} from './service-input';
import {
  costOfNewService,
  costOfService,
  hasUnknownSupply,
  isServiceNameTaken,
  listServicesWithCost,
  normalizeConvexRecord,
  replaceRecipe,
} from './service-store';

export const dynamic = 'force-dynamic'

// required() does not see through the minutes, which turn an empty value into a missing one
const newServiceSchema = serviceInputSchema
  .required({ name: true })
  .refine(({ est_minutes }) => est_minutes !== undefined, 'services.errors.minutes');

async function createServiceInConvex(id: string, clinicId: string, service: Record<string, unknown>, recipe: RecipeEntry[]) {
  const now = new Date().toISOString();
  const serviceDocument = {
    // Column defaults Postgres used to apply
    is_active: true,
    fixed_cost_per_minute_cents: 0,
    variable_cost_cents: 0,
    ...service,
    id,
    clinic_id: clinicId,
    created_at: now,
    updated_at: now,
  };
  // The recipe goes first: if it fails there is no half made service and the person can try again. What
  // that first try left is not added twice
  await replaceRecipe(clinicId, id, recipe);
  await upsertConvexDocumentByLegacyId('services', id, serviceDocument);
  return serviceDocument;
}

async function mirrorServiceToConvex(
  logger: ReturnType<typeof createRouteLogger>,
  service: Record<string, unknown>,
  serviceSupplies: Record<string, unknown>[]
) {
  const id = service.id;
  if (typeof id !== 'string') return;

  try {
    await upsertConvexDocumentByLegacyId('services', id, service);
    for (const row of serviceSupplies) {
      const rowId = row.id;
      if (typeof rowId === 'string') {
        await upsertConvexDocumentByLegacyId('service_supplies', rowId, row);
      }
    }
  } catch (error) {
    logger.error('services.dual_write.convex_failed', {
      serviceId: id,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

export async function GET(request: NextRequest) {
  return withRouteContext(request, async ({ requestId }) => {
    const logger = createRouteLogger(requestId);

    try {
      const { searchParams } = new URL(request.url);
      const search = searchParams.get('search');

      const cookieStore = cookies();
      const clinicContext = await resolveClinicContext({ requestedClinicId: searchParams.get('clinicId'), cookieStore });
      if ('error' in clinicContext) {
        return clinicError(clinicContext.error);
      }
      const { clinicId, userId } = clinicContext;
      const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'services.view');
      if (forbidden) return permissionError();

      if (shouldReturnConvexData('services')) {
        return NextResponse.json(await listServicesWithCost(clinicId, search));
      }

      // Get time settings to calculate fixed costs
      const { data: timeSettings } = await supabaseAdmin
        .from('settings_time')
        .select('*')
        .eq('clinic_id', clinicId)
        .single();

      // Get fixed costs
      const { data: fixedCosts } = await supabaseAdmin
        .from('fixed_costs')
        .select('amount_cents')
        .eq('clinic_id', clinicId);

      // Get assets depreciation
      const { data: assets } = await supabaseAdmin
        .from('assets')
        .select('purchase_price_cents, depreciation_months')
        .eq('clinic_id', clinicId);

      const costPerMinuteCents = fixedCostPerMinuteCents(timeSettings, fixedCosts || [], assets || []);

      // Get services with their supplies relationship
      // Using explicit relationship hint to avoid ambiguity
      let query = supabaseAdmin
        .from('services')
        .select(`
          *,
          service_supplies!service_supplies_service_id_fkey (
            id,
            supply_id,
            qty,
            supplies!service_supplies_supply_id_fkey (
              id,
              name,
              price_cents,
              portions
            )
          )
        `)
        .eq('clinic_id', clinicId)
        .order('name', { ascending: true });

      // Apply search filter
      if (search) {
        query = query.ilike('name', `%${search}%`);
      }

      const { data, error } = await query;

      if (error) {
        logger.error('services.get.query_failed', { error: error.message });
        return NextResponse.json(
          { error: 'Failed to fetch services', message: error.message },
          { status: 500 }
        );
      }

      const servicesWithCost = (data || []).map((service) => ({
        ...service,
        ...costOfService(
          service.est_minutes,
          costPerMinuteCents,
          (service.service_supplies || []).map((line: any) => ({ qty: line.qty, supply: line.supplies }))
        ),
      }));

      return NextResponse.json(servicesWithCost);
    } catch (error) {
      logger.error('services.get.unexpected_error', {
        error: error instanceof Error ? error.message : String(error),
      });
      return unexpectedError();
    }
  });
}

export async function POST(request: NextRequest) {
  return withRouteContext(request, async ({ requestId }) => {
    const logger = createRouteLogger(requestId);

    try {
      const t = await getTranslations();
      const bodyResult = await readJsonBody<Record<string, unknown>>(request);
      if ('error' in bodyResult) {
        return bodyResult.error;
      }
      const rawBody = bodyResult.data;

      const cookieStore = cookies();
      const requestedClinicId = typeof rawBody?.clinic_id === 'string' ? rawBody.clinic_id : undefined;
      const clinicContext = await resolveClinicContext({ requestedClinicId, cookieStore });
      if ('error' in clinicContext) {
        return clinicError(clinicContext.error);
      }
      const { clinicId, userId } = clinicContext;
      const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'services.create');
      if (forbidden || isAnotherClinic(requestedClinicId, clinicId)) return permissionError();

      const invalid = (message: string) => NextResponse.json({ error: 'Validation failed', message }, { status: 400 });
      const duplicated = () =>
        NextResponse.json({ error: 'duplicate_service_name', message: t('services.errors.duplicate_name') }, { status: 409 });

      const parsed = newServiceSchema.safeParse(rawBody);
      if (!parsed.success) return invalid(describeInputProblem(t, parsed.error));
      const input = parsed.data;

      const { name, est_minutes } = input;
      const discount_type = input.discount_type ?? 'none';
      const discount_value = input.discount_value ?? 0;
      if (discount_type === 'percentage' && discount_value > 100) return invalid(t('services.errors.discount_percentage'));

      const recipe = mergeRecipe(input.supplies ?? []);
      const convexOnly = shouldUseConvexOnlyWritePath('services');
      const setsPrices = await canSetPrices(userId, clinicId);
      const bringsPrice = requestedPriceCents(input) !== undefined || input.base_price_cents !== undefined;
      const costCents = convexOnly && !(setsPrices && bringsPrice) ? await costOfNewService(clinicId, est_minutes, recipe) : 0;

      const original_price_cents = newServicePriceCents(input, costCents);
      if (isDiscountOverPrice(original_price_cents, discount_type, discount_value)) {
        return invalid(t('services.errors.discount_over_price'));
      }
      const price_cents = priceAfterDiscount(original_price_cents, discount_type, discount_value);
      const service = {
        name,
        category: input.category ?? 'otros',
        est_minutes,
        description: input.description ?? null,
        original_price_cents, // Price before the discount
        margin_pct: input.margin_pct ?? PROPOSED_MARKUP_PCT,
        discount_type,
        discount_value,
        discount_reason: input.discount_reason ?? null,
      };

      // Who cannot set prices creates it with the proposed one, and never with a price of zero
      if (!setsPrices) {
        const proposed = proposedPriceCents(costCents);
        if (movesPrice({ price_cents: proposed, original_price_cents: proposed, margin_pct: PROPOSED_MARKUP_PCT }, { ...service, price_cents })) {
          return pricePermissionError();
        }
        if (proposed === 0) return invalid(t('services.errors.price_unknown'));
      }

      if (convexOnly) {
        const { id, stored } = await resolveSentId('services', rawBody.id, clinicId);
        if (stored) return NextResponse.json({ data: normalizeConvexRecord(stored) });

        const [taken, unknownSupply] = await Promise.all([
          isServiceNameTaken(clinicId, name),
          hasUnknownSupply(clinicId, recipe),
        ]);
        if (taken) return duplicated();
        if (unknownSupply) return invalid(t('services.errors.supply_missing'));

        const data = await createServiceInConvex(
          id,
          clinicId,
          { ...service, family_name: input.family_name ?? null, price_cents, final_price_with_discount_cents: price_cents },
          recipe
        );
        return NextResponse.json({ data, message: 'Service created successfully' }, { status: 201 });
      }

      // Create the service with new fields (including discount fields)
      // Note: The trigger will calculate price_cents from original_price_cents + discount
      const { data: serviceData, error: serviceError} = await supabaseAdmin
        .from('services')
        .insert({ clinic_id: clinicId, ...service })
        .select()
        .single();

      if (serviceError) {
        logger.error('services.post.create_failed', { error: serviceError.message });

        // Check for duplicate service name
        if (serviceError.code === '23505' && serviceError.message.includes('services_clinic_id_name_key')) {
          return duplicated();
        }
        if (serviceError.code === '22003') {
          return NextResponse.json({ error: 'numeric_overflow', message: t('services.errors.price') }, { status: 400 });
        }

        return NextResponse.json(
          { error: 'Failed to create service', message: serviceError.message },
          { status: 500 }
        );
      }

      let createdServiceSupplies: Record<string, unknown>[] = []

      if (recipe.length > 0) {
        const serviceSupplies = recipe.map((supply) => ({
          service_id: serviceData.id,
          supply_id: supply.supply_id,
          qty: supply.qty
        }))

        const { data: insertedServiceSupplies, error: suppliesError } = await supabaseAdmin
          .from('service_supplies')
          .insert(serviceSupplies)
          .select()

        if (suppliesError) {
          logger.error('services.post.supplies_attach_failed', { error: suppliesError.message });
          // Consider rolling back the service creation here
        } else {
          createdServiceSupplies = (insertedServiceSupplies || []) as Record<string, unknown>[]
        }
      }

      if (serviceData && shouldWriteConvexData('services')) {
        await mirrorServiceToConvex(logger, serviceData as Record<string, unknown>, createdServiceSupplies);
      }

      return NextResponse.json({
        data: serviceData,
        message: 'Service created successfully'
      }, { status: 201 });

    } catch (error) {
      logger.error('services.post.unexpected_error', {
        error: error instanceof Error ? error.message : String(error),
      });
      return unexpectedError();
    }
  });
}
