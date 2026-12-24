import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { readJson } from '@/lib/validation';
import { cookies } from 'next/headers';
import { resolveClinicContext } from '@/lib/clinic';
import { forbiddenIfMissingPermission } from '@/lib/permissions';
import { sumCredit } from '@/lib/calc/treatment-money';
import { findChanged } from '@/lib/patients/changed-meanwhile';
import { listPatientCredit } from '@/lib/patients/patient-credit';
import { findDuplicatePatient } from '@/lib/patients/patient-lookup';
import { getConvexDocumentByLegacyId, listConvexDocumentsByClinic, patchConvexDocumentByLegacyId, deleteConvexDocumentByLegacyId } from '@/lib/convex/server';
import { shouldReturnConvexData, shouldUseConvexOnlyWritePath, shouldWriteConvexData } from '@/lib/data-backend';
import { applyRowOperations } from '@/lib/snapshots/row-batch';
import { patientError, patientNotFound } from '../errors';
import { readPatientBody, refuseDuplicate, refuseForeignOrigin, type PatientUpdate } from '../request-body';

export const dynamic = 'force-dynamic'


type ImportedRecord = Record<string, any>

function normalizeConvexRecord(row: ImportedRecord | null | undefined) {
  if (!row) return null;
  const { _id, _creationTime, legacyId, legacyTable, convex_created_at, convex_updated_at, convex_snapshot_source, ...rest } = row;
  return rest;
}

function isClinicRow(row: ImportedRecord | null | undefined, clinicId: string) {
  return row?.clinic_id === clinicId || row?.clinicId === clinicId;
}

async function getConvexPatient(id: string, clinicId: string) {
  const patient = await getConvexDocumentByLegacyId('patients', id) as ImportedRecord | null;
  if (!patient || !isClinicRow(patient, clinicId)) return null;
  return normalizeConvexRecord(patient);
}

/** Clinical records of the patient. Deleting the patient would leave them without an owner */
async function countPatientRecords(patientId: string, clinicId: string) {
  const [treatments, prescriptions] = await Promise.all([
    listConvexDocumentsByClinic('treatments', clinicId) as Promise<ImportedRecord[]>,
    listConvexDocumentsByClinic('prescriptions', clinicId) as Promise<ImportedRecord[]>,
  ]);
  const ofPatient = (rows: ImportedRecord[]) => rows.filter((row) => row.patient_id === patientId).length;
  return { treatments: ofPatient(treatments), prescriptions: ofPatient(prescriptions) };
}

/** Two people of the clinic may already share a name: only what changes is compared */
async function findNewDuplicate(clinicId: string, current: ImportedRecord, update: PatientUpdate, allowSameName: boolean) {
  const changes = (field: 'first_name' | 'last_name' | 'email') =>
    update[field] !== undefined && update[field] !== (current[field] ?? null);
  const nameChanges = changes('first_name') || changes('last_name');
  const emailChanges = changes('email');
  if (!nameChanges && !emailChanges) return null;

  const merged = { ...current, ...update };
  const patients = await listConvexDocumentsByClinic('patients', clinicId) as ImportedRecord[];
  return findDuplicatePatient(
    patients,
    {
      ...(nameChanges && { first_name: merged.first_name, last_name: merged.last_name }),
      ...(emailChanges && { email: merged.email }),
    },
    { excludeId: current.id, allowSameName }
  );
}

/** The day they arrived is the first visit, unless somebody recorded another one */
function followFirstVisit(current: ImportedRecord, update: PatientUpdate): PatientUpdate {
  const followed = !current.acquisition_date || current.acquisition_date === current.first_visit_date;
  if (update.acquisition_date !== undefined || !update.first_visit_date || !followed) return update;
  return { ...update, acquisition_date: update.first_visit_date };
}

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const cookieStore = cookies();
    const clinicContext = await resolveClinicContext({
      requestedClinicId: request.nextUrl.searchParams.get('clinicId'),
      cookieStore,
    });
    if ('error' in clinicContext) {
      return NextResponse.json({ error: clinicContext.error.message }, { status: clinicContext.error.status });
    }
    const { clinicId, userId } = clinicContext;
    const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'patients.view');
    if (forbidden) return forbidden;

    if (shouldReturnConvexData('patients')) {
      const patient = await getConvexPatient(params.id, clinicId);
      if (!patient) return patientNotFound();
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

    const read = readPatientBody(body, { partial: true, patientId: params.id });
    if ('invalid' in read) return read.invalid;

    if (shouldUseConvexOnlyWritePath('patients')) {
      const [currentPatient, foreignOrigin] = await Promise.all([
        getConvexPatient(params.id, clinicId),
        refuseForeignOrigin(read.update, clinicId),
      ]);
      if (!currentPatient) return patientNotFound();
      if (foreignOrigin) return foreignOrigin;
      const changed = findChanged(currentPatient, body.seen, read.update);
      if (changed) return patientError(409, 'changed_meanwhile', 'It was changed after the form was opened.', { changed });

      const sameAs = await findNewDuplicate(clinicId, currentPatient, read.update, body.allow_same_name === true);
      const duplicate = await refuseDuplicate(sameAs, userId, clinicId);
      if (duplicate) return duplicate;

      const patch = {
        ...followFirstVisit(currentPatient, read.update),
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
    const { acquisition_type: _acquisitionType, ...supabasePatch } = read.update;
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
              const firstName = read.update.first_name || currentPatient.first_name || '';
              const lastName = read.update.last_name || currentPatient.last_name || '';
              fullName = `${firstName} ${lastName}`.trim();
            }
          } catch {
            // Fallback to just the update data
            fullName = `${read.update.first_name || ''} ${read.update.last_name || ''}`.trim();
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
                email: read.update.email || 'Unknown'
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
    const clinicContext = await resolveClinicContext({
      requestedClinicId: request.nextUrl.searchParams.get('clinicId'),
      cookieStore,
    });
    if ('error' in clinicContext) {
      return NextResponse.json({ error: clinicContext.error.message }, { status: clinicContext.error.status });
    }
    const { clinicId, userId } = clinicContext;
    const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'patients.delete');
    if (forbidden) return forbidden;

    if (shouldUseConvexOnlyWritePath('patients')) {
      if (!(await getConvexPatient(params.id, clinicId))) return patientNotFound();

      const records = await countPatientRecords(params.id, clinicId);
      if (records.treatments > 0 || records.prescriptions > 0) {
        return patientError(409, 'patient_in_use', 'The patient has treatments or prescriptions.', { records });
      }

      const movements = await listPatientCredit(clinicId, params.id);
      const creditCents = sumCredit(movements);
      if (creditCents !== 0) {
        return patientError(409, 'patient_has_credit', 'The patient still has money in favor.', { credit_cents: creditCents });
      }

      await applyRowOperations([
        { op: 'delete', table: 'patients', id: params.id },
        ...movements.map(({ id }) => ({ op: 'delete' as const, table: 'patient_credits', id })),
      ]);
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
