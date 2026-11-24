import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { z } from 'zod';
import { readJson } from '@/lib/validation';
import { cookies } from 'next/headers';
import { resolveClinicContext } from '@/lib/clinic';
import { forbiddenIfMissingPermission } from '@/lib/permissions';
import { ACQUISITION_TYPES, buildAcquisitionUpdate } from '@/lib/patients/acquisition';
import { getConvexDocumentByLegacyId, listConvexDocumentsByClinic, patchConvexDocumentByLegacyId, deleteConvexDocumentByLegacyId } from '@/lib/convex/server';
import { shouldReturnConvexData, shouldUseConvexOnlyWritePath, shouldWriteConvexData } from '@/lib/data-backend';

export const dynamic = 'force-dynamic'


const updatePatientSchema = z.object({
  first_name: z.string().min(1).optional(),
  last_name: z.string().min(1).optional(),
  email: z.union([z.string().email(), z.literal(''), z.null()]).optional(),
  phone: z.string().optional().nullable(),
  birth_date: z.string().optional().nullable(),
  first_visit_date: z.string().optional().nullable(),
  gender: z.union([z.enum(['male', 'female', 'other']), z.literal(''), z.null()]).optional(),
  address: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  postal_code: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  active: z.boolean().optional(),
  source_id: z.string().optional().nullable(),
  referred_by_patient_id: z.string().optional().nullable(),
  campaign_id: z.string().optional().nullable(),
  platform_id: z.string().optional().nullable(),
  acquisition_type: z.enum(ACQUISITION_TYPES).optional().nullable(),
  acquisition_date: z.string().optional().nullable()
});

type ImportedRecord = Record<string, any>

function normalizeConvexRecord(row: ImportedRecord | null | undefined) {
  if (!row) return null;
  const { _id, _creationTime, legacyId, legacyTable, convex_created_at, convex_updated_at, convex_snapshot_source, ...rest } = row;
  return rest;
}

function isClinicRow(row: ImportedRecord | null | undefined, clinicId: string) {
  return row?.clinic_id === clinicId || row?.clinicId === clinicId;
}

async function findConvexPatientConflict(
  clinicId: string,
  patient: { first_name?: string | null; last_name?: string | null; email?: string | null },
  excludeId: string
) {
  const rows = await listConvexDocumentsByClinic('patients', clinicId, 500) as ImportedRecord[];
  const normalizedName = `${patient.first_name || ''} ${patient.last_name || ''}`.trim().toLowerCase();
  const normalizedEmail = patient.email?.trim().toLowerCase();

  return rows.find((row) => {
    const rowId = String(row.id || row.legacyId || '');
    if (rowId === excludeId) return false;

    const rowName = `${row.first_name || ''} ${row.last_name || ''}`.trim().toLowerCase();
    const rowEmail = row.email?.trim().toLowerCase();
    return (
      (normalizedName.length > 0 && rowName === normalizedName) ||
      (normalizedEmail && rowEmail === normalizedEmail)
    );
  }) ?? null;
}

async function getConvexPatient(id: string, clinicId: string) {
  const patient = await getConvexDocumentByLegacyId('patients', id) as ImportedRecord | null;
  if (!patient || !isClinicRow(patient, clinicId)) return null;
  return normalizeConvexRecord(patient);
}

async function getConvexTreatmentUsage(patientId: string, clinicId: string) {
  const [treatments, services] = await Promise.all([
    listConvexDocumentsByClinic('treatments', clinicId, 500) as Promise<ImportedRecord[]>,
    listConvexDocumentsByClinic('services', clinicId, 500) as Promise<ImportedRecord[]>,
  ]);
  const serviceNamesById = new Map<string, string>();
  for (const service of services) {
    if (service.id && service.name) serviceNamesById.set(String(service.id), String(service.name));
    if (service.legacyId && service.name) serviceNamesById.set(String(service.legacyId), String(service.name));
  }

  return treatments
    .filter((row) => row.patient_id === patientId || row.patientId === patientId)
    .slice(0, 5)
    .map((row) => ({
      ...row,
      service_name: row.service_id ? serviceNamesById.get(String(row.service_id)) : undefined,
    }));
}

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const cookieStore = cookies();
    const clinicContext = await resolveClinicContext({ cookieStore });
    if ('error' in clinicContext) {
      return NextResponse.json({ error: clinicContext.error.message }, { status: clinicContext.error.status });
    }
    const { clinicId, userId } = clinicContext;
    const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'patients.view');
    if (forbidden) return forbidden;

    if (shouldReturnConvexData('patients')) {
      const patient = await getConvexPatient(params.id, clinicId);
      if (!patient) {
        return NextResponse.json(
          { error: 'Patient not found' },
          { status: 404 }
        );
      }
      return NextResponse.json({ data: patient });
    }

    const { data, error } = await supabaseAdmin
      .from('patients')
      .select('*')
      .eq('id', params.id)
      .eq('clinic_id', clinicId)
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        return NextResponse.json(
          { error: 'Patient not found' },
          { status: 404 }
        );
      }
      console.error('Error fetching patient:', error);
      return NextResponse.json(
        { error: 'Failed to fetch patient', message: error.message },
        { status: 500 }
      );
    }

    return NextResponse.json({ data });
  } catch (error) {
    console.error('Unexpected error in GET /api/patients/[id]:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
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
    const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'patients.edit');
    if (forbidden) return forbidden;

    // Clean empty strings from body - similar to POST
    const cleanedBody = {
      ...(body.first_name && { first_name: body.first_name }),
      ...(body.last_name && { last_name: body.last_name }),
      ...(body.email && body.email.trim() && { email: body.email.trim() }),
      ...(body.phone && { phone: body.phone }),
      ...(body.birth_date && { birth_date: body.birth_date }),
      ...(body.first_visit_date && { first_visit_date: body.first_visit_date }),
      ...(body.gender && { gender: body.gender }),
      ...(body.address && { address: body.address }),
      ...(body.city && { city: body.city }),
      ...(body.postal_code && { postal_code: body.postal_code }),
      ...(body.notes && { notes: body.notes }),
      ...(body.active !== undefined && { active: body.active }),
      ...(body.source_id && { source_id: body.source_id }),
      ...buildAcquisitionUpdate(body),
      ...(
        (body.acquisition_date || body.first_visit_date)
          ? { acquisition_date: (body.acquisition_date || body.first_visit_date) }
          : {}
      )
    };

    // Validate request body
    const validationResult = updatePatientSchema.safeParse(cleanedBody);
    if (!validationResult.success) {
      return NextResponse.json(
        { 
          error: 'Validation failed', 
          message: validationResult.error.errors.map(e => e.message).join(', ')
        },
        { status: 400 }
      );
    }

    if (shouldUseConvexOnlyWritePath('patients')) {
      const currentPatient = await getConvexPatient(params.id, clinicId);
      if (!currentPatient) {
        return NextResponse.json(
          { error: 'Patient not found' },
          { status: 404 }
        );
      }

      const merged = {
        ...currentPatient,
        ...validationResult.data,
      };
      const conflict = await findConvexPatientConflict(clinicId, merged, params.id);
      if (conflict) {
        const fullName = `${merged.first_name || ''} ${merged.last_name || ''}`.trim();
        return NextResponse.json(
          {
            error: conflict.email && merged.email && conflict.email === merged.email
              ? 'DUPLICATE_PATIENT_EMAIL'
              : 'DUPLICATE_PATIENT_NAME',
            data: {
              name: fullName || 'Unknown',
              email: merged.email || 'Unknown',
            },
          },
          { status: 409 }
        );
      }

      const patch = {
        ...validationResult.data,
        updated_at: new Date().toISOString(),
      };
      await patchConvexDocumentByLegacyId('patients', params.id, patch);
      return NextResponse.json({
        data: {
          ...currentPatient,
          ...patch,
        },
        message: 'Patient updated successfully'
      });
    }

    // acquisition_type only exists in Convex
    const { acquisition_type: _acquisitionType, ...supabasePatch } = validationResult.data;
    void _acquisitionType;
    const { data, error } = await supabaseAdmin
      .from('patients')
      .update({
        ...supabasePatch,
        updated_at: new Date().toISOString(),
      })
      .eq('id', params.id)
      .eq('clinic_id', clinicId)
      .select()
      .single();

    if (error) {
      console.error('Error updating patient:', error);

      // Handle unique constraint violations (code 23505)
      // Return error codes + data for client-side i18n translation
      if (error.code === '23505') {
        // Duplicate name constraint
        if (error.message.includes('idx_patients_unique_name_per_clinic')) {
          // Fetch current patient data to get full name (update may be partial)
          let fullName = '';
          try {
            const { data: currentPatient } = await supabaseAdmin
              .from('patients')
              .select('first_name, last_name')
              .eq('id', params.id)
              .single();

            if (currentPatient) {
              // Merge: use updated values if provided, otherwise use current values
              const firstName = validationResult.data.first_name || currentPatient.first_name || '';
              const lastName = validationResult.data.last_name || currentPatient.last_name || '';
              fullName = `${firstName} ${lastName}`.trim();
            }
          } catch {
            // Fallback to just the update data
            fullName = `${validationResult.data.first_name || ''} ${validationResult.data.last_name || ''}`.trim();
          }

          return NextResponse.json(
            {
              error: 'DUPLICATE_PATIENT_NAME',
              data: {
                name: fullName || 'Unknown'
              }
            },
            { status: 409 }
          );
        }
        // Duplicate email constraint
        if (error.message.includes('patients_clinic_id_email_key')) {
          return NextResponse.json(
            {
              error: 'DUPLICATE_PATIENT_EMAIL',
              data: {
                email: validationResult.data.email || 'Unknown'
              }
            },
            { status: 409 }
          );
        }
      }

      return NextResponse.json(
        { error: 'Failed to update patient', message: error.message },
        { status: 500 }
      );
    }

    if (data && shouldWriteConvexData('patients')) {
      try {
        await patchConvexDocumentByLegacyId('patients', params.id, data as Record<string, unknown>);
      } catch (convexError) {
        console.error('[patients PUT] Convex dual-write failed:', convexError);
      }
    }

    return NextResponse.json({
      data,
      message: 'Patient updated successfully'
    });
  } catch (error) {
    console.error('Unexpected error in PUT /api/patients/[id]:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const cookieStore = cookies();
    const clinicContext = await resolveClinicContext({ cookieStore });
    if ('error' in clinicContext) {
      return NextResponse.json({ error: clinicContext.error.message }, { status: clinicContext.error.status });
    }
    const { clinicId, userId } = clinicContext;
    const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'patients.delete');
    if (forbidden) return forbidden;

    if (shouldUseConvexOnlyWritePath('patients')) {
      const usage = await getConvexTreatmentUsage(params.id, clinicId);
      if (usage.length > 0) {
        const serviceNames = usage
          .map((row) => row.service_name)
          .filter(Boolean) as string[];
        const listed = serviceNames.slice(0, 3).join(', ');
        const remaining = Math.max(0, serviceNames.length - 3);
        return NextResponse.json(
          {
            error: 'patient_in_use',
            message: serviceNames.length > 0
              ? `No puedes eliminar este paciente porque tiene ${serviceNames.length} tratamiento(s) registrados (${listed}${remaining > 0 ? ` y ${remaining} más` : ''}). Elimina o reasigna esos tratamientos primero.`
              : 'No puedes eliminar este paciente porque tiene tratamientos registrados.'
          },
          { status: 409 }
        );
      }

      await deleteConvexDocumentByLegacyId('patients', params.id);
      return NextResponse.json({
        message: 'Patient deleted successfully'
      });
    }

    try {
      const { data: treatmentUsage, error: treatmentError } = await supabaseAdmin
        .from('treatments')
        .select('id, treatment_date, service_id')
        .eq('clinic_id', clinicId)
        .eq('patient_id', params.id)
        .limit(5)

      if (treatmentError) {
        console.error('[patients DELETE] Unable to check treatment usage:', treatmentError)
      } else if (treatmentUsage && treatmentUsage.length > 0) {
        const serviceIds = Array.from(new Set(
          treatmentUsage.map((row: any) => row.service_id).filter(Boolean)
        ))
        const serviceNamesById = new Map<string, string>()

        if (serviceIds.length > 0) {
          const { data: services, error: serviceError } = await supabaseAdmin
            .from('services')
            .select('id, name')
            .eq('clinic_id', clinicId)
            .in('id', serviceIds)

          if (serviceError) {
            console.error('[patients DELETE] Unable to check treatment services:', serviceError)
          } else {
            for (const service of services || []) {
              if (service.name) serviceNamesById.set(service.id, service.name)
            }
          }
        }

        const serviceNames = treatmentUsage
          .map((row: any) => serviceNamesById.get(row.service_id))
          .filter(Boolean) as string[]
        const listed = serviceNames.slice(0, 3).join(', ')
        const remaining = Math.max(0, serviceNames.length - 3)
        return NextResponse.json(
          {
            error: 'patient_in_use',
            message: serviceNames.length > 0
              ? `No puedes eliminar este paciente porque tiene ${serviceNames.length} tratamiento(s) registrados (${listed}${remaining > 0 ? ` y ${remaining} más` : ''}). Elimina o reasigna esos tratamientos primero.`
              : 'No puedes eliminar este paciente porque tiene tratamientos registrados.'
          },
          { status: 409 }
        )
      }
    } catch (err) {
      console.error('[patients DELETE] Unexpected usage check error:', err)
    }

    const { error } = await supabaseAdmin
      .from('patients')
      .delete()
      .eq('id', params.id)
      .eq('clinic_id', clinicId);

    if (error) {
      console.error('Error deleting patient:', error);
      return NextResponse.json(
        { error: 'Failed to delete patient', message: error.message },
        { status: 500 }
      );
    }

    if (shouldWriteConvexData('patients')) {
      try {
        await deleteConvexDocumentByLegacyId('patients', params.id);
      } catch (convexError) {
        console.error('[patients DELETE] Convex dual-write failed:', convexError);
      }
    }

    return NextResponse.json({ 
      message: 'Patient deleted successfully'
    });
  } catch (error) {
    console.error('Unexpected error in DELETE /api/patients/[id]:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
