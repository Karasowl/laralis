import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { getTranslations } from 'next-intl/server';
import { cookies } from 'next/headers';
import { clinicError, isAnotherClinic, permissionError } from '@/app/api/assets/clinic-error';
import { resolveClinicContext } from '@/lib/clinic';
import { isSupabaseConfigured } from '@/lib/supabase';
import { readJson } from '@/lib/validation';
import { forbiddenIfMissingPermission } from '@/lib/permissions';
import { listConvexDocumentsByClinic, upsertConvexDocumentByLegacyId, patchConvexDocumentByLegacyId } from '@/lib/convex/server';
import { shouldReturnConvexData, shouldUseConvexOnlyWritePath, shouldWriteConvexData } from '@/lib/data-backend';
import {
  findTimeSettingsProblem,
  hasUnchosenWeek,
  normalizeTimeSettingsRecord,
  readTimeSettingsChanges,
  toTimeSettingsColumns,
  type ImportedRecord,
  type TimeSettingsChanges,
} from './time-settings-record';

export const dynamic = 'force-dynamic'

const LOCAL_STORE_KEY = '__laralisTimeSettingsStore__';

// The in memory store is only for a machine without any database. With Convex as the backend,
// missing Supabase keys must not send the settings of a clinic to memory.
const hasDatabase = () => isSupabaseConfigured() || shouldReturnConvexData('settings_time');

function getLocalStore() {
  const globalAny = globalThis as any;
  if (!globalAny[LOCAL_STORE_KEY]) {
    globalAny[LOCAL_STORE_KEY] = new Map<string, ImportedRecord>();
  }
  return globalAny[LOCAL_STORE_KEY] as Map<string, ImportedRecord>;
}

const missingColumnFromSupabaseError = (error: { message?: string } | null | undefined) => {
  const match = error?.message?.match(/Could not find the '([^']+)' column/);
  return match?.[1] || null;
};

async function getStoredTimeSettings(clinicId: string, fromConvex: boolean): Promise<ImportedRecord | null> {
  if (fromConvex) {
    const rows = await listConvexDocumentsByClinic('settings_time', clinicId, 10) as ImportedRecord[];
    return [...rows].sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')))[0] ?? null;
  }

  const { data, error } = await supabaseAdmin
    .from('settings_time')
    .select('*')
    .eq('clinic_id', clinicId)
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

async function saveTimeSettingsToConvex(
  clinicId: string,
  changes: TimeSettingsChanges,
  existingId?: string | null
): Promise<ImportedRecord> {
  const now = new Date().toISOString();
  const id = existingId || crypto.randomUUID();
  const columns = toTimeSettingsColumns(changes);

  if (existingId) {
    const row = { id, clinic_id: clinicId, ...columns, updated_at: now };
    await patchConvexDocumentByLegacyId('settings_time', existingId, row);
    return row;
  }

  const row = {
    id,
    clinic_id: clinicId,
    working_days_config: null,
    monthly_goal_cents: null,
    ...columns,
    created_at: now,
    updated_at: now,
  };
  await upsertConvexDocumentByLegacyId('settings_time', id, row);
  return row;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const cookieStore = cookies();
    const databaseReady = hasDatabase();
    const searchParams = request.nextUrl.searchParams;
    // The break-even point needs the working days and the goal of the month, not the rest of the settings
    const onlyGoal = searchParams.get('only') === 'goal';

    let clinicId: string | null = null;
    if (databaseReady) {
      const ctx = await resolveClinicContext({ requestedClinicId: searchParams.get('clinicId'), cookieStore });
      if ('error' in ctx) return await clinicError(ctx.error);
      const permission = onlyGoal ? 'break_even.view' : 'settings.view';
      const forbidden = await forbiddenIfMissingPermission(ctx.userId, ctx.clinicId, permission);
      if (forbidden) return forbidden;
      clinicId = ctx.clinicId;
    } else {
      clinicId = searchParams.get('clinicId') || cookieStore.get('clinicId')?.value || null;
    }

    if (!clinicId) {
      return NextResponse.json(
        { error: 'No clinic context available' },
        { status: 400 }
      );
    }

    const stored = databaseReady
      ? await getStoredTimeSettings(clinicId, shouldReturnConvexData('settings_time'))
      : getLocalStore().get(clinicId);
    const settings = normalizeTimeSettingsRecord(stored);
    if (settings && onlyGoal) {
      const { work_days, working_days_config, monthly_goal_cents } = settings;
      const profit = settings.monthly_profit_goal_cents;
      return NextResponse.json({ data: {
        work_days, working_days_config, monthly_goal_cents,
        ...(profit ? { monthly_profit_goal_cents: profit } : {}),
      } });
    }
    return NextResponse.json({ data: settings });
  } catch (error) {
    console.error('Unexpected error in GET /api/settings/time:', error);
    const t = await getTranslations('time.messages');
    return NextResponse.json({ error: t('loadError') }, { status: 500 });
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
    const databaseReady = hasDatabase();

    let clinicId: string | null = null;
    if (databaseReady) {
      const ctx = await resolveClinicContext({ requestedClinicId: typeof body?.clinic_id === 'string' ? body.clinic_id : null, cookieStore });
      if ('error' in ctx) return await clinicError(ctx.error);
      const forbidden = await forbiddenIfMissingPermission(ctx.userId, ctx.clinicId, 'settings.edit');
      if (forbidden || isAnotherClinic(body?.clinic_id, ctx.clinicId)) return await permissionError();
      clinicId = ctx.clinicId;
    } else {
      const cookieClinic = cookieStore.get('clinicId')?.value || null;
      clinicId = (typeof body?.clinic_id === 'string' ? body.clinic_id : null) || cookieClinic;
    }

    if (!clinicId) {
      return NextResponse.json(
        { error: 'No clinic context available' },
        { status: 400 }
      );
    }

    const convexOnly = shouldUseConvexOnlyWritePath('settings_time');
    const storedRow = databaseReady
      ? await getStoredTimeSettings(clinicId, convexOnly)
      : getLocalStore().get(clinicId) ?? null;
    const stored = normalizeTimeSettingsRecord(storedRow);
    const changes = readTimeSettingsChanges(body);
    // The names that are stored below say that the person chose the week too
    if (changes.working_days_config === undefined && hasUnchosenWeek(storedRow)) changes.working_days_config = null;
    // And a week that is chosen by itself needs them beside it, or it would read as one that nobody chose
    if (changes.working_days_config && stored) changes.work_days ??= stored.work_days;
    const problem = findTimeSettingsProblem(changes, stored);

    if (problem) {
      const message = (await getTranslations())(problem);
      return NextResponse.json({ error: message, message }, { status: 400 });
    }

    // Switch modes in a single patch. Older schedule forms may echo a null collections goal.
    if (changes.monthly_profit_goal_cents) changes.monthly_goal_cents = null;
    if (changes.monthly_goal_cents && (convexOnly || stored?.monthly_profit_goal_cents)) changes.monthly_profit_goal_cents = null;

    const respond = (row: ImportedRecord) => NextResponse.json({
      data: normalizeTimeSettingsRecord(row),
      message: stored ? 'Time settings updated' : 'Time settings created'
    });

    if (!databaseReady) {
      const record = {
        ...storedRow,
        clinic_id: clinicId,
        ...toTimeSettingsColumns(changes),
        updated_at: new Date().toISOString()
      };
      getLocalStore().set(clinicId, record);
      return respond(record);
    }

    if (convexOnly) {
      const saved = await saveTimeSettingsToConvex(clinicId, changes, stored?.id ?? null);
      return respond({ ...storedRow, ...saved });
    }

    const dbPayload = toTimeSettingsColumns(changes);
    let result;

    const savePayload = async (payload: Record<string, unknown>) => {
      if (stored?.id) {
        return supabaseAdmin
          .from('settings_time')
          .update({
            ...payload,
            updated_at: new Date().toISOString()
          })
          .eq('id', stored.id)
          .select()
          .single();
      }

      return supabaseAdmin
        .from('settings_time')
        .insert({
          clinic_id: clinicId,
          ...payload
        })
        .select()
        .single();
    };

    let attemptedPayload = { ...dbPayload };
    result = await savePayload(attemptedPayload);

    for (let attempts = 0; result.error && attempts < 5; attempts += 1) {
      const missingColumn = missingColumnFromSupabaseError(result.error);
      if (!missingColumn || !(missingColumn in attemptedPayload)) break;
      if (missingColumn === 'monthly_profit_goal_cents' || missingColumn === 'monthly_goal_cents') break;

      const { [missingColumn]: _removed, ...nextPayload } = attemptedPayload;
      attemptedPayload = nextPayload;
      result = await savePayload(attemptedPayload);
    }

    if (result.error) {
      throw new Error(result.error.message);
    }

    if (result.data && shouldWriteConvexData('settings_time')) {
      try {
        await saveTimeSettingsToConvex(clinicId, changes, result.data.id);
      } catch (convexError) {
        console.error('[settings/time POST] Convex dual-write failed:', convexError);
      }
    }

    return respond(result.data);

  } catch (error) {
    console.error('Unexpected error in POST /api/settings/time:', error);
    const t = await getTranslations('time.messages');
    return NextResponse.json({ error: t('saveError'), message: t('saveError') }, { status: 500 });
  }
}

// PUT method for explicit updates
export async function PUT(request: NextRequest): Promise<NextResponse> {
  return POST(request); // Same logic as POST for upsert
}
