import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { cookies } from 'next/headers';
import { resolveClinicContext } from '@/lib/clinic';
import { z } from 'zod';
import { readJson } from '@/lib/validation';
import { forbiddenIfMissingPermission } from '@/lib/permissions';
import { getConvexDocumentByLegacyId, patchConvexDocumentByLegacyId } from '@/lib/convex/server';
import { shouldUseConvexOnlyWritePath, shouldWriteConvexData } from '@/lib/data-backend';
import { canRegisterTreatmentPayment, getTreatmentOutstandingBalanceCents } from '@/lib/calc/treatment-payment';
import { storeMoney, toCreditRows } from '@/lib/patients/patient-credit';
import { centsSchema } from '../../cents';
import { treatmentError } from '../../errors';
import { moneyOfNow, withLatest } from '../../treatment-money';
import { getPaidCents, withoutConvexFields, type TreatmentRow } from '../../treatment-row';

export const dynamic = 'force-dynamic';

interface RouteParams {
  params: { id: string };
}

const paymentSchema = z.object({
  clinic_id: z.string().optional(),
  /** What the patient pays now */
  amount_cents: centsSchema,
  /** What is paid with the money that the patient has in favor */
  credit_cents: centsSchema.optional(),
  /** The balance the person had on screen when charging */
  expected_balance_cents: z.coerce.number().int().nonnegative().optional(),
}).refine(({ amount_cents, credit_cents = 0 }) => amount_cents + credit_cents > 0, {
  message: 'Amount must be positive',
}).refine(({ credit_cents = 0, expected_balance_cents }) => credit_cents === 0 || expected_balance_cents !== undefined, {
  // The balance goes down with it, so the same request can not use the credit twice
  message: 'expected_balance_cents is required to use the credit',
});

interface PaymentRequest {
  clinicId: string;
  userId: string;
  id: string;
  payment: z.infer<typeof paymentSchema>;
}

/** Null when nothing was saved because somebody else changed the treatment meanwhile */
async function registerPayment({ clinicId, userId, id, payment }: PaymentRequest): Promise<NextResponse | null> {
  const { amount_cents, credit_cents = 0, expected_balance_cents } = payment;
  const treatment = await getConvexDocumentByLegacyId('treatments', id) as TreatmentRow | null;
  if (!treatment || treatment.clinic_id !== clinicId) {
    return NextResponse.json({ error: 'Treatment not found' }, { status: 404 });
  }

  // Same rule the screens use to offer the payment
  const currentBalance = getTreatmentOutstandingBalanceCents(treatment);
  if (currentBalance > 0 && !canRegisterTreatmentPayment(treatment)) {
    return treatmentError(409, 'payment_not_allowed', 'Cancelled and refunded treatments do not take payments.');
  }
  // Someone else charged meanwhile, or this same payment was saved and its answer got lost
  if (expected_balance_cents !== undefined && expected_balance_cents !== currentBalance) {
    return treatmentError(409, 'balance_changed', 'The balance is not the one on screen anymore.', moneyOfNow(treatment));
  }
  if (amount_cents + credit_cents > currentBalance) {
    return NextResponse.json(
      {
        error: 'Payment exceeds balance',
        code: 'payment_exceeds_balance',
        message: `Maximum payment allowed: ${currentBalance} cents`,
        max_payment_cents: currentBalance,
      },
      { status: 400 }
    );
  }

  const chargedCents = amount_cents + credit_cents;
  const newBalance = currentBalance - chargedCents;
  const changes = {
    amount_paid_cents: getPaidCents(treatment) + chargedCents,
    pending_balance_cents: newBalance,
    is_paid: newBalance <= 0,
    ...(credit_cents > 0 && { credit_used_cents: Number(treatment.credit_used_cents ?? 0) + credit_cents }),
    updated_at: new Date().toISOString(),
  };
  const stored = await storeMoney({
    clinicId,
    treatment: { read: treatment, changes },
    credits: credit_cents === 0 ? [] : toCreditRows([{ kind: 'used', cents: -credit_cents }], {
      idOf: () => crypto.randomUUID(),
      clinic_id: clinicId,
      patient_id: treatment.patient_id,
      treatment_id: id,
      created_by: userId,
    }),
  });
  if (stored.result === 'changed') return null;
  if (stored.result === 'not_enough') {
    return treatmentError(409, 'not_enough_credit', 'The patient does not have that much in favor.', {
      credit_cents: stored.creditCents,
    });
  }

  return NextResponse.json({
    data: {
      ...withoutConvexFields(treatment),
      ...changes,
      balance_cents: newBalance,
      payment_registered_cents: chargedCents,
    },
    message: changes.is_paid ? 'Payment completed - fully paid' : 'Payment registered successfully',
  });
}

/**
 * POST /api/treatments/[id]/payment
 * Register a partial or full payment for a treatment
 */
export async function POST(
  request: NextRequest,
  { params }: RouteParams
) {
  try {
    const bodyResult = await readJson(request);
    if ('error' in bodyResult) {
      return bodyResult.error;
    }
    const body = bodyResult.data;
    const parsed = paymentSchema.safeParse(body);

    if (!parsed.success) {
      const message = parsed.error.errors.map(err => err.message).join(', ');
      return NextResponse.json(
        { error: 'Validation failed', message },
        { status: 400 }
      );
    }

    const { amount_cents, clinic_id } = parsed.data;
    const cookieStore = cookies();
    const clinicContext = await resolveClinicContext({ requestedClinicId: clinic_id, cookieStore });

    if ('error' in clinicContext) {
      return NextResponse.json(
        { error: clinicContext.error.message },
        { status: clinicContext.error.status }
      );
    }

    const { clinicId, userId } = clinicContext;
    const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'treatments.mark_paid');
    if (forbidden) return forbidden;

    if (shouldUseConvexOnlyWritePath('treatments')) {
      return await withLatest(() => registerPayment({ clinicId, userId, id: params.id, payment: parsed.data }));
    }

    // Get current treatment
    const { data: treatment, error: fetchError } = await supabaseAdmin
      .from('treatments')
      .select('id, price_cents, amount_paid_cents, pending_balance_cents, status, is_paid')
      .eq('id', params.id)
      .eq('clinic_id', clinicId)
      .single();

    if (fetchError || !treatment) {
      return NextResponse.json(
        { error: 'Treatment not found' },
        { status: 404 }
      );
    }

    // Get current pending balance
    const currentBalance = treatment.pending_balance_cents || 0;

    // Validate payment doesn't exceed pending balance
    if (amount_cents > currentBalance) {
      return NextResponse.json(
        {
          error: 'Payment exceeds balance',
          message: `Maximum payment allowed: ${currentBalance} cents`,
          max_payment_cents: currentBalance
        },
        { status: 400 }
      );
    }

    // Calculate new values
    const currentPaid = treatment.amount_paid_cents || 0;
    const newPaid = currentPaid + amount_cents;
    const newBalance = currentBalance - amount_cents;

    // Update treatment - directly set pending_balance_cents
    // Note: is_paid is calculated by trigger based on pending_balance_cents
    const { data: updated, error: updateError } = await supabaseAdmin
      .from('treatments')
      .update({
        amount_paid_cents: newPaid,
        pending_balance_cents: newBalance,
        updated_at: new Date().toISOString(),
      })
      .eq('id', params.id)
      .eq('clinic_id', clinicId)
      .select('id, price_cents, amount_paid_cents, pending_balance_cents, is_paid, status')
      .single();

    if (updateError) {
      console.error('Error registering payment:', updateError);
      return NextResponse.json(
        { error: 'Failed to register payment', message: updateError.message },
        { status: 500 }
      );
    }

    if (updated && shouldWriteConvexData('treatments')) {
      try {
        await patchConvexDocumentByLegacyId('treatments', params.id, updated as Record<string, unknown>)
      } catch (convexError) {
        console.error('[treatments payment] Convex mirror failed:', convexError)
      }
    }

    return NextResponse.json({
      data: {
        ...updated,
        balance_cents: updated.pending_balance_cents || 0,
        payment_registered_cents: amount_cents,
      },
      message: updated.is_paid ? 'Payment completed - fully paid' : 'Payment registered successfully',
    });
  } catch (error) {
    console.error('Unexpected error in POST /api/treatments/[id]/payment:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
