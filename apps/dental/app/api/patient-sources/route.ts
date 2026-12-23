import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { cookies } from 'next/headers';
import { resolveClinicContext } from '@/lib/clinic';
import { forbiddenIfMissingPermission } from '@/lib/permissions';
import { z } from 'zod';
import { readJson } from '@/lib/validation';
import { listConvexDocumentsByClinic, upsertConvexDocumentByLegacyId } from '@/lib/convex/server';
import { shouldReturnConvexData, shouldUseConvexOnlyWritePath, shouldWriteConvexData } from '@/lib/data-backend';

export const dynamic = 'force-dynamic'


const patientSourceSchema = z.object({
  name: z.string().min(1, 'Name is required'),
  description: z.string().optional().nullable(),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional().nullable(),
  icon: z.string().optional().nullable(),
  is_active: z.boolean().optional()
});

export async function GET(request: NextRequest) {
  try {
    const cookieStore = cookies();
    const searchParams = request.nextUrl.searchParams;
    const clinicContext = await resolveClinicContext({ requestedClinicId: searchParams.get('clinicId'), cookieStore });
    if ('error' in clinicContext) {
      return NextResponse.json({ error: clinicContext.error.message }, { status: clinicContext.error.status });
    }
    const { clinicId, userId } = clinicContext;
    const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'patients.view');
    if (forbidden) return forbidden;

    const activeOnly = searchParams.get('active') === 'true';

    if (!clinicId) {
      return NextResponse.json(
        { error: 'No clinic context available' },
        { status: 400 }
      );
    }

    if (shouldReturnConvexData('patient_sources')) {
      const sources = (await listConvexDocumentsByClinic('patient_sources', clinicId))
        .map(({ _id, _creationTime, legacyId, legacyTable, convex_created_at, convex_updated_at, convex_snapshot_source, ...source }: Record<string, unknown>) => source)
      // Only the ones somebody turned off: Convex fills no defaults, and many have no value
      const filtered = activeOnly ? sources.filter((source) => source.is_active !== false) : sources
      filtered.sort((a: any, b: any) => {
        const systemDelta = Number(Boolean(b.is_system)) - Number(Boolean(a.is_system))
        if (systemDelta !== 0) return systemDelta
        return String(a.name || '').localeCompare(String(b.name || ''))
      })
      return NextResponse.json({ data: filtered })
    }

    let query = supabaseAdmin
      .from('patient_sources')
      .select('*')
      .eq('clinic_id', clinicId)
      .order('is_system', { ascending: false })
      .order('name', { ascending: true });

    if (activeOnly) {
      query = query.eq('is_active', true);
    }

    const { data, error } = await query;

    if (error) {
      console.error('Error fetching patient sources:', error);
      return NextResponse.json(
        { error: 'Failed to fetch patient sources', message: error.message },
        { status: 500 }
      );
    }

    return NextResponse.json({ data: data || [] });
  } catch (error) {
    console.error('Unexpected error in GET /api/patient-sources:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const bodyResult = await readJson(request);
    if ('error' in bodyResult) {
      return bodyResult.error;
    }
    const body = bodyResult.data as Record<string, any>;
    const cookieStore = cookies();
    const clinicContext = await resolveClinicContext({ requestedClinicId: body?.clinic_id, cookieStore });
    if ('error' in clinicContext) {
      return NextResponse.json({ error: clinicContext.error.message }, { status: clinicContext.error.status });
    }
    const { clinicId, userId } = clinicContext;
    const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'patients.create');
    if (forbidden) return forbidden;

    if (!clinicId) {
      return NextResponse.json(
        { error: 'No clinic context available' },
        { status: 400 }
      );
    }

    // Validate request body
    const validationResult = patientSourceSchema.safeParse(body);
    if (!validationResult.success) {
      return NextResponse.json(
        { 
          error: 'Validation failed', 
          message: validationResult.error.errors.map(e => e.message).join(', ')
        },
        { status: 400 }
      );
    }

    const sourceData = {
      ...validationResult.data,
      is_active: validationResult.data.is_active ?? true,
      clinic_id: clinicId,
      is_system: false // Las creadas por el usuario no son del sistema
    };

    if (shouldUseConvexOnlyWritePath('patient_sources')) {
      const existing = (await listConvexDocumentsByClinic('patient_sources', clinicId))
        .find((source: any) => String(source.name || '').trim().toLowerCase() === String(sourceData.name || '').trim().toLowerCase())
      if (existing) {
        return NextResponse.json(
          {
            error: 'Nombre duplicado',
            message: 'Ya existe una vía con este nombre en esta clínica.'
          },
          { status: 400 }
        )
      }

      const id = crypto.randomUUID()
      const now = new Date().toISOString()
      const document = {
        ...sourceData,
        id,
        created_at: now,
        updated_at: now,
      }
      await upsertConvexDocumentByLegacyId('patient_sources', id, document)

      return NextResponse.json({
        data: document,
        message: 'Patient source created successfully'
      })
    }

    const { data, error } = await supabaseAdmin
      .from('patient_sources')
      .insert(sourceData)
      .select()
      .single();

    if (error) {
      console.error('Error creating patient source:', error);
      
      // Check for duplicate name error
      if (error.code === '23505') {
        return NextResponse.json(
          { 
            error: 'Nombre duplicado', 
            message: 'Ya existe una vía con este nombre en esta clínica.' 
          },
          { status: 400 }
        );
      }
      
      return NextResponse.json(
        { error: 'Failed to create patient source', message: error.message },
        { status: 500 }
      );
    }

    if (data && shouldWriteConvexData('patient_sources')) {
      try {
        await upsertConvexDocumentByLegacyId('patient_sources', data.id, data as Record<string, unknown>)
      } catch (convexError) {
        console.error('[patient-sources] Convex mirror failed:', convexError)
      }
    }

    return NextResponse.json({ 
      data,
      message: 'Patient source created successfully'
    });
  } catch (error) {
    console.error('Unexpected error in POST /api/patient-sources:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
