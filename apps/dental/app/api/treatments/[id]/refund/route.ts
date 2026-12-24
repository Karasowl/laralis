import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { cookies } from 'next/headers';
import { resolveClinicContext } from '@/lib/clinic';
import { forbiddenIfMissingPermission } from '@/lib/permissions';
import { deleteTreatmentFromCalendar } from '@/lib/google-calendar';
import { getTreatmentOutstandingBalanceCents } from '@/lib/calc/treatment-payment';
import { z } from 'zod';
import { readJson, validateSchema } from '@/lib/validation';
import { getConvexDocumentByLegacyId, patchConvexDocumentByLegacyId } from '@/lib/convex/server';
import { shouldUseConvexOnlyWritePath, shouldWriteConvexData } from '@/lib/data-backend';
import { treatmentError } from '../../errors';
import { getPaidCents, withoutConvexFields } from '../../treatment-row';

export const dynamic = 'force-dynamic'

const refundSchema = z.object({
  clinic_id: z.string().uuid().optional(),
  refund_reason: z.string().trim().min(1),
  /** What the window says that is given back */
  expected_paid_cents: z.number().int().optional(),
});

interface RouteParams {
  params: { id: string };
}

/**
 * PATCH /api/treatments/[id]/refund
 *
 * Marks a treatment as refunded. This is irreversible.
 *
 * Financial impact:
 * - Revenue from this treatment becomes $0 (money returned to patient)
 * - Costs are STILL incurred:
 *   - Variable costs (materials already used)
 *   - Fixed costs (professional time already spent)
 * - Total loss = variable_cost_cents + (fixed_cost_per_minute_cents * minutes)
 */
export async function PATCH(
  request: NextRequest,
  { params }: RouteParams
) {
  try {
    const bodyResult = await readJson(request);
    if ('error' in bodyResult) {
      return bodyResult.error;
    }
    const parsed = validateSchema(refundSchema, bodyResult.data);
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
    const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'treatments.mark_paid');
    if (forbidden) return forbidden;

    const { refund_reason, expected_paid_cents } = body;

    if (shouldUseConvexOnlyWritePath('treatments')) {
      const treatment = await getConvexDocumentByLegacyId('treatments', params.id) as Record<string, any> | null
      if (!treatment || treatment.clinic_id !== clinicId) {
        return NextResponse.json({
          error: 'Treatment not found',
          code: 'NOT_FOUND'
        }, { status: 404 })
      }

      if (treatment.is_refunded) {
        return NextResponse.json({
          error: 'This treatment has already been refunded',
          code: 'ALREADY_REFUNDED'
        }, { status: 400 })
      }

      if (treatment.status === 'cancelled') {
        return NextResponse.json({
          error: 'Cannot refund a cancelled treatment',
          code: 'CANNOT_REFUND_CANCELLED'
        }, { status: 400 })
      }

      // Same rule the screen uses to offer it. A refund counts the materials and the time as
      // lost, and an appointment that has not happened has not spent them
      if (treatment.status !== 'completed') {
        return treatmentError(409, 'refund_not_allowed', 'Only completed treatments can be refunded.')
      }
      // Somebody charged with the window open, and the patient would be given back less than they paid
      if (expected_paid_cents !== undefined && expected_paid_cents !== getPaidCents(treatment)) {
        return treatmentError(409, 'paid_changed', 'What was paid is not what is on screen anymore.', {
          balance_cents: getTreatmentOutstandingBalanceCents(treatment),
          price_cents: Number(treatment.price_cents ?? 0),
        })
      }

      const refundedAt = new Date().toISOString()
      const patch = {
        is_refunded: true,
        refunded_at: refundedAt,
        refund_reason: refund_reason.trim(),
        google_event_id: null,
        updated_at: refundedAt,
      }
      await patchConvexDocumentByLegacyId('treatments', params.id, patch)

      const variableCost = treatment.variable_cost_cents || 0
      const fixedCostPerMinute = treatment.fixed_cost_per_minute_cents || 0
      const minutes = treatment.duration_minutes || 0
      const fixedCost = fixedCostPerMinute * minutes
      const totalLoss = variableCost + fixedCost

      return NextResponse.json({
        data: {
          ...withoutConvexFields(treatment),
          ...patch,
        },
        message: 'Treatment refunded successfully',
        refundDetails: {
          refunded_at: refundedAt,
          variable_cost_loss: variableCost,
          fixed_cost_loss: fixedCost,
          total_loss: totalLoss,
          original_price: treatment.price_cents
        }
      })
    }

    // First, fetch the treatment to verify it exists and check its current state
    const { data: treatment, error: fetchError } = await supabaseAdmin
      .from('treatments')
      .select('id, status, is_refunded, google_event_id, patient_id, service_id, variable_cost_cents, duration_minutes, fixed_cost_per_minute_cents, price_cents')
      .eq('id', params.id)
      .eq('clinic_id', clinicId)
      .single();

    if (fetchError || !treatment) {
      return NextResponse.json({
        error: 'Treatment not found',
        code: 'NOT_FOUND'
      }, { status: 404 });
    }

    // Check if already refunded
    if (treatment.is_refunded) {
      return NextResponse.json({
        error: 'This treatment has already been refunded',
        code: 'ALREADY_REFUNDED'
      }, { status: 400 });
    }

    // Check if cancelled (cannot refund cancelled treatments)
    if (treatment.status === 'cancelled') {
      return NextResponse.json({
        error: 'Cannot refund a cancelled treatment',
        code: 'CANNOT_REFUND_CANCELLED'
      }, { status: 400 });
    }

    // Update the treatment to mark it as refunded
    const refundedAt = new Date().toISOString();
    const { data: updatedTreatment, error: updateError } = await supabaseAdmin
      .from('treatments')
      .update({
        is_refunded: true,
        refunded_at: refundedAt,
        refund_reason: refund_reason.trim(),
        updated_at: refundedAt
      })
      .eq('id', params.id)
      .eq('clinic_id', clinicId)
      .select()
      .single();

    if (updateError) {
      console.error('Error refunding treatment:', updateError);
      return NextResponse.json({
        error: 'Failed to process refund',
        message: updateError.message
      }, { status: 500 });
    }

    if (updatedTreatment && shouldWriteConvexData('treatments')) {
      try {
        await patchConvexDocumentByLegacyId('treatments', params.id, updatedTreatment as Record<string, unknown>)
      } catch (convexError) {
        console.error('[treatments refund] Convex mirror failed:', convexError)
      }
    }

    // Delete from Google Calendar if connected (since treatment is now refunded)
    if (treatment.google_event_id) {
      try {
        await deleteTreatmentFromCalendar(clinicId, treatment.google_event_id);
        // Clear the google_event_id
        await supabaseAdmin
          .from('treatments')
          .update({ google_event_id: null })
          .eq('id', params.id);
      } catch (e) {
        console.warn('[treatments refund] Failed to delete event from Google Calendar:', e);
        // Don't fail the refund if calendar deletion fails
      }
    }

    // Calculate the loss for this refund for the response
    const variableCost = treatment.variable_cost_cents || 0;
    const fixedCostPerMinute = treatment.fixed_cost_per_minute_cents || 0;
    const minutes = treatment.duration_minutes || 0;
    const fixedCost = fixedCostPerMinute * minutes;
    const totalLoss = variableCost + fixedCost;

    return NextResponse.json({
      data: updatedTreatment,
      message: 'Treatment refunded successfully',
      refundDetails: {
        refunded_at: refundedAt,
        variable_cost_loss: variableCost,
        fixed_cost_loss: fixedCost,
        total_loss: totalLoss,
        original_price: treatment.price_cents
      }
    });
  } catch (error) {
    console.error('Unexpected error in PATCH /api/treatments/[id]/refund:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
