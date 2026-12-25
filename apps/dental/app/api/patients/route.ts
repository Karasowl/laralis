import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { cookies } from 'next/headers';
import { resolveClinicContext } from '@/lib/clinic';
import { withRouteContext } from '@/lib/api/route-handler';
import { createRouteLogger } from '@/lib/api/logger';
import { readJsonBody } from '@/lib/api/validation';
import { forbiddenIfMissingPermission } from '@/lib/permissions';
import { NO_ORIGIN } from '@/lib/patients/acquisition';
import { toListedPatient } from '@/lib/patients/listed-patient';
import { summarizePatientActivity } from '@/lib/patients/patient-activity';
import { findDuplicatePatient, matchesPatientSearch } from '@/lib/patients/patient-lookup';
import { idFromRequest, wasChangedSinceSaved } from '@/lib/patients/request-id';
import { listConvexDocumentsByClinic, listConvexTable, upsertConvexDocumentByLegacyId } from '@/lib/convex/server';
import { shouldCompareConvexData, shouldReturnConvexData, shouldUseConvexOnlyWritePath, shouldWriteConvexData } from '@/lib/data-backend';
import { patientError } from './errors';
import { readPatientBody, refuseDuplicate, refuseForeignOrigin } from './request-body';

export const dynamic = 'force-dynamic'


export async function GET(request: NextRequest) {
  return withRouteContext(request, async ({ requestId }) => {
    const logger = createRouteLogger(requestId);

    try {
      const cookieStore = cookies();
      const searchParams = request.nextUrl.searchParams;

      const clinicContext = await resolveClinicContext({
        requestedClinicId: searchParams.get('clinicId'),
        cookieStore,
      });

      if ('error' in clinicContext) {
        return NextResponse.json({ error: clinicContext.error.message }, { status: clinicContext.error.status });
      }

      const { clinicId, userId } = clinicContext;
      const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'patients.view');
      if (forbidden) return forbidden;

      const search = searchParams.get('search');

      if (shouldReturnConvexData('patients')) {
        // Only the Patients screen asks for it. The others go on receiving the whole record
        const isPatientsScreen = searchParams.get('include_activity') === 'true';
        // What each patient did and owes comes from treatments, so it needs its permission
        const withActivity =
          isPatientsScreen && !(await forbiddenIfMissingPermission(userId, clinicId, 'treatments.view'));
        const [data, treatments] = await Promise.all([
          getPatientsFromConvex(clinicId, search),
          withActivity ? listConvexDocumentsByClinic('treatments', clinicId) as Promise<ImportedRecord[]> : null,
        ]);
        const rows = isPatientsScreen ? data.map(toListedPatient) : data;
        if (!treatments) return NextResponse.json({ data: rows });

        const activity = summarizePatientActivity(treatments);
        return NextResponse.json({
          data: rows.map((patient) => ({ ...patient, activity: activity.get(String(patient.id)) ?? null })),
        });
      }

      let query = supabaseAdmin
        .from('patients')
        .select(`
          *,
          source:patient_sources(*),
          campaign:marketing_campaigns(id, name),
          platform:categories(id, name, display_name),
          referred_by:patients!referred_by_patient_id(id, first_name, last_name)
        `)
        .eq('clinic_id', clinicId)
        .order('created_at', { ascending: false });

      if (search) {
        query = query.or(`first_name.ilike.%${search}%,last_name.ilike.%${search}%,email.ilike.%${search}%`);
      }

      const { data, error } = await query;

      if (error) {
        logger.error('patients.get.query_failed', { error: error.message });
        return NextResponse.json(
          { error: 'Failed to fetch patients', message: error.message },
          { status: 500 }
        );
      }

      if (shouldCompareConvexData('patients')) {
        await comparePatientsWithConvex(logger, clinicId, search, data || []);
      }

      return NextResponse.json({ data: data || [] });
    } catch (error) {
      logger.error('patients.get.unexpected_error', {
        error: error instanceof Error ? error.message : String(error),
      });
      return NextResponse.json(
        { error: 'Internal server error' },
        { status: 500 }
      );
    }
  });
}

type ImportedRecord = Record<string, any>

async function getPatientsFromConvex(clinicId: string, search: string | null): Promise<ImportedRecord[]> {
  const [patientRows, sourceRows, campaignRows, categoryRows] = await Promise.all([
    listConvexDocumentsByClinic('patients', clinicId) as Promise<ImportedRecord[]>,
    listConvexDocumentsByClinic('patient_sources', clinicId) as Promise<ImportedRecord[]>,
    listConvexDocumentsByClinic('marketing_campaigns', clinicId) as Promise<ImportedRecord[]>,
    listConvexTable('categories') as Promise<ImportedRecord[]>,
  ]);

  const sourceById = byId(sourceRows);
  const campaignById = byId(campaignRows);
  const categoryById = byId(categoryRows);
  const patientById = byId(patientRows);

  return patientRows
    .filter((row) => matchesPatientSearch(row, search))
    .sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')))
    .map((row) => {
      const patient = normalizeConvexRecord(row) as ImportedRecord;
      const referredBy = row.referred_by_patient_id ? patientById.get(String(row.referred_by_patient_id)) : null;

      return {
        ...patient,
        source: row.source_id ? normalizeConvexRecord(sourceById.get(String(row.source_id))) : null,
        campaign: row.campaign_id ? normalizeConvexRecord(campaignById.get(String(row.campaign_id))) : null,
        platform: row.platform_id ? normalizeConvexRecord(categoryById.get(String(row.platform_id))) : null,
        referred_by: referredBy
          ? {
              id: referredBy.id,
              first_name: referredBy.first_name,
              last_name: referredBy.last_name,
            }
          : null,
      };
    });
}

function byId(rows: ImportedRecord[]) {
  return new Map(
    rows.flatMap((row) => {
      const ids = [row.id, row.legacyId].filter(Boolean).map((id) => String(id));
      return ids.map((id) => [id, row] as const);
    })
  );
}

function normalizeConvexRecord(row: ImportedRecord | null | undefined) {
  if (!row) return null;
  const { _id, _creationTime, legacyId, legacyTable, convex_created_at, convex_updated_at, convex_snapshot_source, ...rest } = row;
  return rest;
}

async function comparePatientsWithConvex(
  logger: ReturnType<typeof createRouteLogger>,
  clinicId: string,
  search: string | null,
  supabaseRows: unknown[]
) {
  try {
    const convexRows = await getPatientsFromConvex(clinicId, search);
    if (convexRows.length !== supabaseRows.length) {
      logger.warn('patients.dual_read.count_mismatch', {
        clinicId,
        search: search ?? null,
        supabase: supabaseRows.length,
        convex: convexRows.length,
      });
    }
  } catch (error) {
    logger.error('patients.dual_read.convex_failed', {
      clinicId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

async function createPatientInConvex(
  id: string,
  clinicId: string,
  patientData: Record<string, unknown>
) {
  const now = new Date().toISOString();
  const row = {
    active: true,
    ...patientData,
    id,
    clinic_id: clinicId,
    created_at: now,
    updated_at: now,
  };

  await upsertConvexDocumentByLegacyId('patients', id, row);
  return row;
}

async function mirrorPatientToConvex(
  logger: ReturnType<typeof createRouteLogger>,
  patient: Record<string, unknown>
) {
  const id = patient.id;
  if (typeof id !== 'string') return;

  try {
    await upsertConvexDocumentByLegacyId('patients', id, patient);
  } catch (error) {
    logger.error('patients.dual_write.convex_failed', {
      patientId: id,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

export async function POST(request: NextRequest) {
  return withRouteContext(request, async ({ requestId }) => {
    const logger = createRouteLogger(requestId);

    try {
      const bodyResult = await readJsonBody<Record<string, unknown> & { clinic_id?: string }>(request);
      if ('error' in bodyResult) {
        return bodyResult.error;
      }
      const body = bodyResult.data;
      const cookieStore = cookies();

      const clinicContext = await resolveClinicContext({
        requestedClinicId: body?.clinic_id,
        cookieStore,
      });

      if ('error' in clinicContext) {
        return NextResponse.json({ error: clinicContext.error.message }, { status: clinicContext.error.status });
      }

      const { clinicId, userId } = clinicContext;
      const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'patients.create');
      if (forbidden) return forbidden;

      const read = readPatientBody(body);
      if ('invalid' in read) return read.invalid;

      const acquisitionDate = read.update.acquisition_date || read.update.first_visit_date;
      const patientData = {
        ...read.update,
        ...(acquisitionDate && { acquisition_date: acquisitionDate }),
        clinic_id: clinicId,
      };

      if (shouldUseConvexOnlyWritePath('patients')) {
        // The same form sent again is the same patient, not another one with their name
        const id = idFromRequest(clinicId, body.request_id);
        const [patients, foreignOrigin] = await Promise.all([
          listConvexDocumentsByClinic('patients', clinicId) as Promise<ImportedRecord[]>,
          refuseForeignOrigin(read.update, clinicId),
        ]);
        if (foreignOrigin) return foreignOrigin;
        const savedBefore = patients.find((patient) => patient.id === id);
        if (wasChangedSinceSaved(savedBefore)) {
          return patientError(409, 'already_saved', 'This form was saved before, and the patient was changed since.');
        }
        const sameAs = findDuplicatePatient(patients, patientData, {
          excludeId: id,
          allowSameName: body.allow_same_name === true,
        });
        const duplicate = await refuseDuplicate(sameAs, userId, clinicId);
        if (duplicate) return duplicate;

        // It writes over what the first try saved, so what was cleared since then has to go
        const cleared = savedBefore && { ...NO_ORIGIN, acquisition_date: null };
        const data = await createPatientInConvex(id, clinicId, { ...cleared, ...patientData });
        return NextResponse.json({
          data,
          message: 'Patient created successfully',
        });
      }

      // acquisition_type only exists in Convex
      const { acquisition_type: _acquisitionType, ...supabaseRow } = patientData;
      void _acquisitionType;
      const { data, error } = await supabaseAdmin
        .from('patients')
        .insert(supabaseRow)
        .select()
        .single();

      if (error) {
        logger.error('patients.post.insert_failed', {
          code: error.code,
          error: error.message,
        });

        // Handle unique constraint violations (code 23505)
        // Return error codes + data for client-side i18n translation
        if (error.code === '23505') {
          // Duplicate name constraint
          if (error.message.includes('idx_patients_unique_name_per_clinic')) {
            const fullName = `${patientData.first_name || ''} ${patientData.last_name || ''}`.trim();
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
                  email: patientData.email || 'Unknown'
                }
              },
              { status: 409 }
            );
          }
        }

        return NextResponse.json(
          { error: 'Failed to create patient', message: error.message },
          { status: 500 }
        );
      }

      if (data && shouldWriteConvexData('patients')) {
        await mirrorPatientToConvex(logger, data as Record<string, unknown>);
      }

      return NextResponse.json({
        data,
        message: 'Patient created successfully',
      });
    } catch (error) {
      logger.error('patients.post.unexpected_error', {
        error: error instanceof Error ? error.message : String(error),
      });
      return NextResponse.json(
        { error: 'Internal server error' },
        { status: 500 }
      );
    }
  });
}
