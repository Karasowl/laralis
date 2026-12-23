import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import type { ServiceWithCost } from '@/lib/types';
import { cookies } from 'next/headers';
import { resolveClinicContext } from '@/lib/clinic';
import { forbiddenIfMissingPermission } from '@/lib/permissions';
import { getConvexDocumentByLegacyId } from '@/lib/convex/server';
import { shouldReturnConvexData } from '@/lib/data-backend';
import { fixedCostPerMinuteCents, readFixedCostPerMinuteCents } from '../../clinic-costs';
import { costOfService, normalizeConvexRecord, readRecipeLines } from '../../service-store';

export const dynamic = 'force-dynamic'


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
    const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'financial_reports.view');
    if (forbidden) return forbidden;

    if (shouldReturnConvexData('services')) {
      const service = await getConvexDocumentByLegacyId('services', params.id) as Record<string, any> | null
      if (!service || service.clinic_id !== clinicId) {
        return NextResponse.json({ error: 'Service not found' }, { status: 404 })
      }

      const [recipe, costPerMinuteCents] = await Promise.all([
        readRecipeLines(clinicId, params.id),
        readFixedCostPerMinuteCents(clinicId),
      ])
      return NextResponse.json({
        data: {
          ...normalizeConvexRecord(service),
          ...costOfService(service.est_minutes, costPerMinuteCents, recipe),
        }
      })
    }

    // Get service details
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

    // Get service supplies with supply details for variable cost calculation
    const { data: serviceSupplies, error: suppliesError } = await supabaseAdmin
      .from('service_supplies')
      .select('*, supplies!service_supplies_supply_id_fkey(price_cents, portions)')
      .eq('service_id', params.id);

    if (suppliesError) {
      console.error('Error fetching service supplies:', suppliesError);
      return NextResponse.json(
        { error: 'Failed to fetch service supplies', message: suppliesError.message },
        { status: 500 }
      );
    }

    const [{ data: settingsTime }, { data: fixedCosts }, { data: assets }] = await Promise.all([
      supabaseAdmin.from('settings_time').select('*').eq('clinic_id', clinicId).maybeSingle(),
      supabaseAdmin.from('fixed_costs').select('amount_cents').eq('clinic_id', clinicId),
      supabaseAdmin.from('assets').select('purchase_price_cents, depreciation_months').eq('clinic_id', clinicId),
    ]);

    const serviceWithCost: ServiceWithCost = {
      ...service,
      ...costOfService(
        service.est_minutes,
        fixedCostPerMinuteCents(settingsTime, fixedCosts || [], assets || []),
        (serviceSupplies || []).map((line: any) => ({ qty: line.qty, supply: line.supplies }))
      )
    };

    return NextResponse.json({ data: serviceWithCost });
  } catch (error) {
    console.error('Unexpected error in GET /api/services/[id]/cost:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
