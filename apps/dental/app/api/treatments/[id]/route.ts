import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { cookies } from 'next/headers';
import { resolveClinicContext } from '@/lib/clinic';
import { syncTreatmentToCalendar, deleteTreatmentFromCalendar, CalendarSyncResult } from '@/lib/google-calendar';
import { z } from 'zod';
import { readJson, validateSchema } from '@/lib/validation';
import { forbiddenIfMissingPermission } from '@/lib/permissions';
import { getConvexDocumentByLegacyId, listConvexDocumentsByClinic, listConvexTable, patchConvexDocumentByLegacyId, deleteConvexDocumentByLegacyId } from '@/lib/convex/server';
import { findChanged } from '@/lib/patients/changed-meanwhile';
import { followFirstVisit } from '@/lib/patients/first-visit';
import { deriveTreatmentPaymentState, getTreatmentOutstandingBalanceCents } from '@/lib/calc/treatment-payment';
import { shouldUseConvexOnlyWritePath, shouldWriteConvexData } from '@/lib/data-backend';
import { getClinicToday, isCalendarDate, timeToMinutes } from '@/lib/calendar/clinic-time';
import { holdsSlot } from '@/lib/calendar/conflict-detection';
import { findBlockingAppointments } from '@/lib/calendar/server-conflicts';
import { normalizeTreatmentForList } from '@/convex/treatmentList';
import { centsSchema } from '../cents';
import { appointmentConflict, treatmentError } from '../errors';
import { releaseDeletedTreatment } from '../treatment-links';
import { withoutConvexFields, type TreatmentRow } from '../treatment-row';

export const dynamic = 'force-dynamic'

const treatmentUpdateSchema = z.object({
  clinic_id: z.string().uuid().optional(),
  patient_id: z.string().uuid().optional(),
  service_id: z.string().uuid().optional(),
  treatment_date: z.string().refine(isCalendarDate, 'Invalid date').optional(),
  treatment_time: z.string().refine((value) => !value || timeToMinutes(value) !== null, 'Invalid time').optional(),
  minutes: z.coerce.number().int().positive().optional(),
  fixed_per_minute_cents: z.coerce.number().int().nonnegative().optional(),
  variable_cost_cents: z.coerce.number().int().nonnegative().optional(),
  margin_pct: z.coerce.number().nonnegative().optional(),
  price_cents: centsSchema.optional(),
  amount_paid_cents: centsSchema.optional(),
  pending_balance_cents: centsSchema.optional(),
  status: z.enum(['pending', 'scheduled', 'in_progress', 'completed', 'cancelled', 'no_show']).optional(),
  notes: z.string().optional(),
  /** What may be saved, as far as the form knows. More than one when the answer to a change got lost */
  expected_money: z.array(z.object({ price_cents: z.number(), balance_cents: z.number() })).optional(),
  seen: z.array(z.object({ patient_id: z.string(), notes: z.string().nullable() }).partial()).optional(),
  snapshot_costs: z.unknown().optional(),
  _allow_service_change: z.boolean().optional(),
}).refine((data) => Object.keys(data).length > 0, {
  message: 'No fields to update',
});

interface RouteParams {
  params: { id: string };
}

/** True when saving `next` takes time on the calendar that `current` did not have yet */
function takesNewTime(current: TreatmentRow, next: TreatmentRow) {
  const today = getClinicToday()
  if (!holdsSlot(next, today)) return false
  return (
    !holdsSlot(current, today) ||
    next.treatment_date !== current.treatment_date ||
    timeToMinutes(next.treatment_time) !== timeToMinutes(current.treatment_time) ||
    Number(next.duration_minutes) > Number(current.duration_minutes)
  )
}

/** Why the change can not be saved, or null when it can */
async function findUpdateProblem(clinicId: string, current: TreatmentRow, changes: TreatmentRow) {
  const next = { ...current, ...changes }

  const refundedFields = ['status', 'price_cents', 'pending_balance_cents', 'amount_paid_cents']
  if (current.is_refunded && refundedFields.some((field) => changes[field] !== undefined && changes[field] !== current[field])) {
    return treatmentError(409, 'ALREADY_REFUNDED', 'A refunded treatment keeps its status and its money.')
  }
  if (changes.patient_id !== undefined && changes.patient_id !== current.patient_id) {
    const patient = await getConvexDocumentByLegacyId('patients', changes.patient_id) as TreatmentRow | null
    if (patient?.clinic_id !== clinicId) {
      return treatmentError(404, 'patient_not_found', 'Patient not found in this clinic.')
    }
  }
  if (changes.service_id !== undefined && changes.service_id !== current.service_id) {
    const service = await getConvexDocumentByLegacyId('services', changes.service_id) as TreatmentRow | null
    if (service?.clinic_id !== clinicId) {
      return treatmentError(404, 'service_not_found', 'Service not found in this clinic.')
    }
  }

  const changesMoney = changes.price_cents !== undefined || changes.pending_balance_cents !== undefined
  const accountedCents = Number(next.pending_balance_cents || 0) + (changes.amount_paid_cents ?? 0)
  if (changesMoney && accountedCents > Number(next.price_cents || 0)) {
    return treatmentError(400, 'balance_exceeds_price', 'What was paid and what is owed can not add up to more than the price.')
  }

  return findTimeProblem(clinicId, current, next)
}

/** The appointment that already has the new hour of this one, or null when it is free */
async function findTimeProblem(clinicId: string, current: TreatmentRow, next: TreatmentRow) {
  if (!takesNewTime(current, next)) return null
  const conflicts = await findBlockingAppointments({
    clinicId,
    date: next.treatment_date,
    time: next.treatment_time,
    durationMinutes: Number(next.duration_minutes || next.minutes || 30),
    excludeId: String(current.id ?? current.legacyId),
  })
  return conflicts.length > 0 ? appointmentConflict(conflicts) : null
}

/** One treatment with its names, for the links that open it straight from the calendar */
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const clinicContext = await resolveClinicContext({
      requestedClinicId: request.nextUrl.searchParams.get('clinicId'),
      cookieStore: cookies(),
    });
    if ('error' in clinicContext) {
      return NextResponse.json({ error: clinicContext.error.message }, { status: clinicContext.error.status });
    }
    const { clinicId, userId } = clinicContext;
    const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'treatments.view');
    if (forbidden) return forbidden;

    const treatment = await getConvexDocumentByLegacyId('treatments', params.id) as TreatmentRow | null;
    if (!treatment || treatment.clinic_id !== clinicId) {
      return NextResponse.json({ error: 'Treatment not found' }, { status: 404 });
    }
    const [patient, service] = await Promise.all([
      getConvexDocumentByLegacyId('patients', String(treatment.patient_id)) as Promise<TreatmentRow | null>,
      getConvexDocumentByLegacyId('services', String(treatment.service_id)) as Promise<TreatmentRow | null>,
    ]);
    return NextResponse.json({
      data: {
        ...normalizeTreatmentForList(withoutConvexFields(treatment)),
        patient: patient && { id: patient.id, first_name: patient.first_name, last_name: patient.last_name },
        service: service && { id: service.id, name: service.name, variable_cost_cents: service.variable_cost_cents },
      },
    });
  } catch (error) {
    console.error('Unexpected error in GET /api/treatments/[id]:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PUT(
  request: NextRequest,
  { params }: RouteParams
) {
  try {
    const bodyResult = await readJson(request);
    if ('error' in bodyResult) {
      return bodyResult.error;
    }
    const parsed = validateSchema(treatmentUpdateSchema, bodyResult.data);
    if ('error' in parsed) {
      return parsed.error;
    }
    const body = parsed.data;
    const cookieStore = cookies();
    const clinicContext = await resolveClinicContext({ requestedClinicId: body?.clinic_id, cookieStore });
    if ('error' in clinicContext) {
      return NextResponse.json({ error: clinicContext.error.message }, { status: clinicContext.error.status });
    }
    const { clinicId, userId } = clinicContext;
    const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'treatments.edit');
    if (forbidden) return forbidden;

    // En edición protegemos snapshot: no permitimos cambiar service_id salvo que se indique
    if (typeof body.service_id === 'string' && body._allow_service_change !== true) {
      delete body.service_id;
    }

    // Map UI payload to possible DB columns (parcial: solo campos presentes)
    const payload: any = { clinic_id: clinicId, updated_at: new Date().toISOString() };
    if (body.patient_id !== undefined) payload.patient_id = body.patient_id;
    if (body.service_id !== undefined) payload.service_id = body.service_id;
    if (body.treatment_date !== undefined) payload.treatment_date = body.treatment_date;
    if (body.treatment_time !== undefined) payload.treatment_time = body.treatment_time || null;
    if (body.minutes !== undefined) {
      payload.duration_minutes = body.minutes;
      payload.minutes = body.minutes; // alias legacy
    }
    if (body.fixed_per_minute_cents !== undefined) {
      payload.fixed_cost_per_minute_cents = body.fixed_per_minute_cents;
      payload.fixed_per_minute_cents = body.fixed_per_minute_cents; // alias legacy
    }
    if (body.variable_cost_cents !== undefined) payload.variable_cost_cents = body.variable_cost_cents;
    if (body.margin_pct !== undefined) payload.margin_pct = body.margin_pct;
    if (body.price_cents !== undefined) payload.price_cents = body.price_cents;
    if (body.amount_paid_cents !== undefined) payload.amount_paid_cents = body.amount_paid_cents;
    if (body.pending_balance_cents !== undefined) payload.pending_balance_cents = body.pending_balance_cents;
    if (body.status !== undefined) payload.status = (body.status === 'pending' ? 'scheduled' : body.status);
    if (body.notes !== undefined) payload.notes = body.notes;
    if (body.snapshot_costs !== undefined) payload.snapshot_costs = body.snapshot_costs;

    // (ya incluimos alias arriba si aplica)

    if (shouldUseConvexOnlyWritePath('treatments')) {
      const current = await getConvexDocumentByLegacyId('treatments', params.id) as Record<string, any> | null
      if (!current || current.clinic_id !== clinicId) {
        return NextResponse.json({ error: 'Treatment not found' }, { status: 404 })
      }

      const changed = findChanged(current, body.seen, payload)
      if (changed) {
        return treatmentError(409, 'changed_meanwhile', 'It was changed after the form was opened.', { changed })
      }

      const priceBefore = Number(current.price_cents ?? 0)
      const balanceBefore = getTreatmentOutstandingBalanceCents(current)
      // Price and balance go together: somebody may have charged just what the price went down
      const isOnScreen = body.expected_money?.some((known) =>
        known.price_cents === Math.round(priceBefore) && known.balance_cents === balanceBefore) ?? true
      if (!isOnScreen) {
        return treatmentError(409, 'balance_changed', 'The balance is not the one on screen anymore.', {
          balance_cents: balanceBefore,
          price_cents: priceBefore,
        })
      }

      const changesMoney = [payload.price_cents, payload.pending_balance_cents, payload.amount_paid_cents]
        .some((cents) => cents !== undefined)
      if (changesMoney) {
        const cannotCharge = await forbiddenIfMissingPermission(userId, clinicId, 'treatments.mark_paid')
        const priceCents: number = payload.price_cents ?? priceBefore
        // Read from the balance, because some old ones do not say how much was paid
        const paidOfPrice = Math.max(0, priceBefore - balanceBefore)
        // Whoever may not charge takes part of what was paid with a price typed wrong. It is back when they correct it
        const paidBefore = balanceBefore > 0 ? paidOfPrice : Math.max(paidOfPrice, current.paid_before_lower_price_cents ?? 0)
        let paidBeforeLowerPrice: number | null = null

        if (payload.amount_paid_cents !== undefined) {
          payload.pending_balance_cents ??= Math.max(0, priceCents - payload.amount_paid_cents)
        } else if (payload.pending_balance_cents === undefined) {
          if (balanceBefore > 0 && priceCents < paidBefore) {
            return treatmentError(400, 'price_below_paid', 'The patient already paid more than that price.')
          }
          // A new price does not change what was paid, so what is owed moves with it. One that was paid in
          // full stays that way, unless whoever raises the price may not say that the difference was paid
          const isStillPaid = balanceBefore === 0 && (!cannotCharge || priceCents <= paidBefore)
          payload.pending_balance_cents = isStillPaid ? 0 : priceCents - paidBefore
          if (cannotCharge && priceCents < paidBefore) paidBeforeLowerPrice = paidBefore
        }
        if (paidBeforeLowerPrice !== (current.paid_before_lower_price_cents ?? null)) {
          payload.paid_before_lower_price_cents = paidBeforeLowerPrice
        }
        // The screens edit the price and the balance, and what was paid follows from both
        payload.amount_paid_cents ??= Math.max(0, priceCents - payload.pending_balance_cents)

        const paidNow = Math.max(payload.amount_paid_cents, priceCents - payload.pending_balance_cents)
        if (cannotCharge && paidNow > paidBefore) return cannotCharge
      }

      const problem = await findUpdateProblem(clinicId, current, payload)
      if (problem) return problem

      // Reproduce trigger 73 (calculate_treatment_is_paid), which also fires on UPDATE:
      // re-derive is_paid + clamp pending from the effective status/pending when either
      // changed (Supabase mode gets this from the DB trigger).
      if (payload.status !== undefined || payload.pending_balance_cents !== undefined) {
        const effectiveStatus = payload.status !== undefined ? payload.status : current.status
        const { pendingBalanceCents, isPaid } = deriveTreatmentPaymentState({
          pendingBalanceCents: payload.pending_balance_cents ?? balanceBefore,
          status: effectiveStatus,
        })
        // Only what changes. Somebody may be charging it now, and writing the debt that was read
        // a moment ago would bring it back
        if (payload.pending_balance_cents !== undefined || current.pending_balance_cents == null) {
          payload.pending_balance_cents = pendingBalanceCents
        }
        if (isPaid !== current.is_paid) payload.is_paid = isPaid
      }

      await patchConvexDocumentByLegacyId('treatments', params.id, payload)
      const updated = {
        ...current,
        ...payload,
      }

      // Somebody else may have saved the same hour between the check above and this one
      const takenMeanwhile = await findTimeProblem(clinicId, current, updated)
      if (takenMeanwhile) {
        const before = Object.fromEntries(Object.keys(payload).map((field) => [field, current[field] ?? null]))
        await patchConvexDocumentByLegacyId('treatments', params.id, before)
        return takenMeanwhile
      }

      // Reproduce cancel_treatment_reminder (trigger 61): when the status becomes
      // terminal, cancel this treatment's pending reminders.
      if (
        payload.status !== undefined &&
        ['completed', 'cancelled', 'no_show'].includes(String(payload.status)) &&
        String(current.status) === 'scheduled'
      ) {
        try {
          const reminders = await listConvexDocumentsByClinic('scheduled_reminders', clinicId) as Array<Record<string, any>>
          const nowIso = new Date().toISOString()
          for (const reminder of reminders) {
            if (String(reminder.treatment_id) === String(params.id) && reminder.status === 'pending') {
              await patchConvexDocumentByLegacyId('scheduled_reminders', String(reminder.id ?? reminder.legacyId), {
                status: 'cancelled',
                processed_at: nowIso,
                updated_at: nowIso,
              })
            }
          }
        } catch (e) {
          console.warn('[treatments PUT] Failed to cancel Convex reminders:', e)
        }
      }

      try {
        await followFirstVisit(clinicId, current, updated)
      } catch (e) {
        console.warn('[treatments PUT] Failed to adjust Convex patient first_visit_date:', e)
      }

      return NextResponse.json({
        data: withoutConvexFields(updated),
        message: 'Treatment updated successfully',
      })
    }

    // Attempt update; if a column doesn't exist, remove and retry up to 4 times
    const triedMissing: Set<string> = new Set();
    let result = await supabaseAdmin
      .from('treatments')
      .update(payload)
      .eq('id', params.id)
      .eq('clinic_id', clinicId)
      .select()
      .single();

    for (let attempt = 0; attempt < 4 && result.error; attempt++) {
      const msg = result.error.message || '';
      const match = msg.match(/Could not find the '([^']+)' column/);
      if (!match) break;
      const missing = match[1];
      if (triedMissing.has(missing)) break;
      triedMissing.add(missing);
      delete (payload as any)[missing];
      result = await supabaseAdmin
        .from('treatments')
        .update(payload)
        .eq('id', params.id)
        .eq('clinic_id', clinicId)
        .select()
        .single();
    }

    if (result.error) {
      console.error('Error updating treatment:', result.error);
      return NextResponse.json({ error: 'Failed to update treatment', message: result.error.message }, { status: 500 });
    }

    if (result.data && shouldWriteConvexData('treatments')) {
      try {
        await patchConvexDocumentByLegacyId('treatments', params.id, result.data as Record<string, unknown>)
      } catch (convexError) {
        console.error('[treatments PUT] Convex mirror failed:', convexError)
      }
    }

    // If treatment is completed and its date predates patient's first_visit_date, adjust it.
    try {
      const updated = result.data as any;
      const patientId = updated?.patient_id;
      const status = updated?.status;
      const clinic = clinicId;
      if (patientId && status === 'completed') {
        const { data: rows, error: earliestErr } = await supabaseAdmin
          .from('treatments')
          .select('treatment_date')
          .eq('clinic_id', clinic)
          .eq('patient_id', patientId)
          .eq('status', 'completed')
          .order('treatment_date', { ascending: true })
          .limit(1);
        if (!earliestErr && rows && rows.length > 0) {
          const earliest = rows[0].treatment_date;
          const { data: pat, error: patErr } = await supabaseAdmin
            .from('patients')
            .select('id, first_visit_date')
            .eq('clinic_id', clinic)
            .eq('id', patientId)
            .single();
          if (!patErr && pat) {
            const current = pat.first_visit_date as string | null;
            if (!current || (typeof current === 'string' && current > earliest)) {
              await supabaseAdmin
                .from('patients')
                .update({ first_visit_date: earliest })
                .eq('id', patientId)
                .eq('clinic_id', clinic);
            }
          }
        }
      }
    } catch (e) {
      console.warn('[treatments PUT] Failed to adjust patient first_visit_date:', e);
    }

    // Update scheduled reminders if date/time changed
    if (body.treatment_date !== undefined || body.treatment_time !== undefined) {
      try {
        const updated = result.data as any;
        const newDate = updated.treatment_date;
        const newTime = updated.treatment_time || '12:00:00';
        const appointmentDateTime = new Date(`${newDate}T${newTime}`);

        // Get pending reminders for this treatment
        const { data: pendingReminders } = await supabaseAdmin
          .from('scheduled_reminders')
          .select('id, reminder_type')
          .eq('treatment_id', params.id)
          .eq('clinic_id', clinicId)
          .eq('status', 'pending');

        if (pendingReminders && pendingReminders.length > 0) {
          for (const reminder of pendingReminders) {
            let hoursOffset = 24; // default for reminder_24h
            if (reminder.reminder_type === 'reminder_2h') {
              hoursOffset = 2;
            }

            const newScheduledFor = new Date(appointmentDateTime.getTime() - hoursOffset * 60 * 60 * 1000);

            await supabaseAdmin
              .from('scheduled_reminders')
              .update({ scheduled_for: newScheduledFor.toISOString() })
              .eq('id', reminder.id);
          }
          console.info(`[treatments PUT] Updated ${pendingReminders.length} scheduled reminders for treatment ${params.id}`);
        }
      } catch (e) {
        console.warn('[treatments PUT] Failed to update scheduled reminders:', e);
      }
    }

    // Sync to Google Calendar if connected
    let calendarSync: CalendarSyncResult | null = null;
    try {
      const updated = result.data as any;
      if (updated) {
        // Fetch patient and service names for the event
        const { data: patient } = await supabaseAdmin
          .from('patients')
          .select('first_name, last_name')
          .eq('id', updated.patient_id)
          .single();
        const { data: service } = await supabaseAdmin
          .from('services')
          .select('name')
          .eq('id', updated.service_id)
          .single();

        const patientName = patient ? `${patient.first_name} ${patient.last_name}` : 'Patient';
        const serviceName = service?.name || 'Treatment';
        const currentStatus = updated.status === 'scheduled' ? 'pending' : updated.status;

        calendarSync = await syncTreatmentToCalendar(clinicId, {
          id: updated.id,
          patient_name: patientName,
          service_name: serviceName,
          treatment_date: updated.treatment_date,
          treatment_time: updated.treatment_time,
          duration_minutes: updated.duration_minutes || 30,
          status: currentStatus,
          google_event_id: updated.google_event_id,
        });

        // Update google_event_id if it changed (new event created or event deleted)
        const newEventId = calendarSync.success ? calendarSync.eventId : null;
        if (newEventId !== updated.google_event_id) {
          await supabaseAdmin
            .from('treatments')
            .update({ google_event_id: newEventId })
            .eq('id', updated.id);
        }
      }
    } catch (e) {
      console.warn('[treatments PUT] Failed to sync to Google Calendar:', e);
      calendarSync = {
        success: false,
        error: { code: 'api_error', message: e instanceof Error ? e.message : 'Unexpected error' }
      };
    }

    return NextResponse.json({
      data: result.data,
      message: 'Treatment updated successfully',
      calendarSync: calendarSync || undefined
    });
  } catch (error) {
    console.error('Unexpected error in PUT /api/treatments/[id]:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: RouteParams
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
    const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'treatments.delete');
    if (forbidden) return forbidden;

    if (shouldUseConvexOnlyWritePath('treatments')) {
      const treatment = await getConvexDocumentByLegacyId('treatments', params.id) as Record<string, any> | null
      if (!treatment || treatment.clinic_id !== clinicId) {
        return NextResponse.json({ error: 'Treatment not found' }, { status: 404 })
      }

      try {
        const reminders = await listConvexTable('scheduled_reminders').catch(() => [])
        await Promise.all(
          reminders
            .filter((row: any) => row.treatment_id === params.id && row.clinic_id === clinicId)
            .map((row: any) => {
              const rowId = String(row.id || row.legacyId || '')
              return rowId ? deleteConvexDocumentByLegacyId('scheduled_reminders', rowId) : Promise.resolve()
            })
        )
      } catch (e) {
        console.warn('[treatments DELETE] Failed to delete Convex reminders:', e)
      }

      await deleteConvexDocumentByLegacyId('treatments', params.id)
      try {
        await followFirstVisit(clinicId, treatment, null)
      } catch (e) {
        console.warn('[treatments DELETE] Failed to adjust Convex patient first_visit_date:', e)
      }
      try {
        await releaseDeletedTreatment(clinicId, params.id)
      } catch (e) {
        console.warn('[treatments DELETE] Failed to release the prescription or the booking request:', e)
      }

      return NextResponse.json({ data: null, message: 'Treatment deleted successfully' })
    }

    // First, get the treatment to check for google_event_id
    const { data: treatment } = await supabaseAdmin
      .from('treatments')
      .select('google_event_id')
      .eq('id', params.id)
      .eq('clinic_id', clinicId)
      .single();

    // Delete scheduled reminders for this treatment
    const { error: reminderError } = await supabaseAdmin
      .from('scheduled_reminders')
      .delete()
      .eq('treatment_id', params.id)
      .eq('clinic_id', clinicId);

    if (reminderError) {
      console.warn('[treatments DELETE] Failed to delete scheduled reminders:', reminderError);
      // Continue with treatment deletion even if reminder deletion fails
    }

    const { error } = await supabaseAdmin
      .from('treatments')
      .delete()
      .eq('id', params.id)
      .eq('clinic_id', clinicId);

    if (error) {
      console.error('Error deleting treatment:', error);
      return NextResponse.json({ error: 'Failed to delete treatment', message: error.message }, { status: 500 });
    }

    if (shouldWriteConvexData('treatments')) {
      try {
        await deleteConvexDocumentByLegacyId('treatments', params.id)
      } catch (convexError) {
        console.error('[treatments DELETE] Convex mirror failed:', convexError)
      }
    }

    // Delete event from Google Calendar if it exists
    if (treatment?.google_event_id) {
      try {
        await deleteTreatmentFromCalendar(clinicId, treatment.google_event_id);
      } catch (e) {
        console.warn('[treatments DELETE] Failed to delete event from Google Calendar:', e);
      }
    }

    return NextResponse.json({ data: null, message: 'Treatment deleted successfully' });
  } catch (error) {
    console.error('Unexpected error in DELETE /api/treatments/[id]:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

