import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { getTranslations } from 'next-intl/server';
import type { z } from 'zod';
import { clinicError, isAnotherClinic, permissionError } from '@/app/api/assets/clinic-error';
import { toMonthlyCents } from '@/lib/calc/fixed-costs';
import { resolveClinicContext } from '@/lib/clinic';
import { toClinicDateISO } from '@/lib/date-utils';
import { pesosToCents } from '@/lib/money';
import { forbiddenIfMissingPermission, type Permission } from '@/lib/permissions';
import { readJson } from '@/lib/validation';
import { zFixedCostForm, type ZFixedCost } from '@/lib/zod';

/** Answer with a text that the screen can show as it comes */
export async function fixedCostError(key: string, status: number) {
  const message = (await getTranslations())(key);
  return NextResponse.json({ error: message, message }, { status });
}

/** The current month of the clinic, as YYYY-MM */
export const clinicMonth = () => toClinicDateISO().slice(0, 7);

// Not a month to come: the stored amount is what the cost takes today, and every screen adds it
const isKnownMonth = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value) && value <= clinicMonth();

/**
 * Checks who sends a fixed cost and what it holds. The screen says its clinic in the body, because
 * the cookie may already be the one of another open tab.
 */
export async function readFixedCostRequest<T extends Partial<ZFixedCost>>(
  request: NextRequest,
  permission: Permission,
  schema: z.ZodType<T, z.ZodTypeDef, unknown>
) {
  const bodyResult = await readJson(request);
  if ('error' in bodyResult) return { response: bodyResult.error };
  const { id: sentId, amount_pesos, frequency, effective_from, ...body } = bodyResult.data as Record<string, unknown>;

  const requestedClinicId = typeof body.clinic_id === 'string'
    ? body.clinic_id
    : request.nextUrl.searchParams.get('clinicId');
  const context = await resolveClinicContext({ requestedClinicId, cookieStore: cookies() });
  if ('error' in context) return { response: await clinicError(context.error) };
  const { clinicId, userId } = context;
  const forbidden = await forbiddenIfMissingPermission(userId, clinicId, permission);
  if (forbidden || isAnotherClinic(requestedClinicId, clinicId)) return { response: await permissionError() };

  // The amount is the one of each payment. Without a frequency it is paid every month.
  if (typeof amount_pesos === 'number') body.amount_cents = pesosToCents(amount_pesos);
  const paid = zFixedCostForm.shape.frequency.safeParse(frequency);
  if (!paid.success) return { response: await fixedCostError('validation.invalid', 400) };
  const payment = typeof body.amount_cents === 'number'
    ? { frequency: paid.data, payment_cents: Math.round(body.amount_cents) }
    : undefined;
  if (payment) body.amount_cents = toMonthlyCents(payment.payment_cents, payment.frequency);

  // Undefined when nobody said since when it applies, null when it is since always
  if (effective_from != null && !isKnownMonth(effective_from)) {
    return { response: await fixedCostError('fixedCosts.validation.effective_from', 400) };
  }

  const result = schema.safeParse({ ...body, clinic_id: clinicId });
  if (!result.success) return { response: await fixedCostError(result.error.issues[0].message, 400) };

  const { id: _id, clinic_id: _clinicId, created_at: _createdAt, ...cost } = result.data;
  return { clinicId, sentId, cost, payment, effectiveFrom: effective_from as string | null | undefined };
}
