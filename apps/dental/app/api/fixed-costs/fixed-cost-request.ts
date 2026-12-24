import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { getTranslations } from 'next-intl/server';
import type { z } from 'zod';
import { clinicError, isAnotherClinic, permissionError } from '@/app/api/assets/clinic-error';
import { toMonthlyCents } from '@/app/fixed-costs/monthly-amount';
import { resolveClinicContext } from '@/lib/clinic';
import { pesosToCents } from '@/lib/money';
import { forbiddenIfMissingPermission, type Permission } from '@/lib/permissions';
import { readJson } from '@/lib/validation';
import { zFixedCostForm, type ZFixedCost } from '@/lib/zod';

/** Answer with a text that the screen can show as it comes */
export async function fixedCostError(key: string, status: number) {
  const message = (await getTranslations())(key);
  return NextResponse.json({ error: message, message }, { status });
}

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
  const { id: sentId, amount_pesos, frequency, ...body } = bodyResult.data as Record<string, unknown>;

  const requestedClinicId = typeof body.clinic_id === 'string'
    ? body.clinic_id
    : request.nextUrl.searchParams.get('clinicId');
  const context = await resolveClinicContext({ requestedClinicId, cookieStore: cookies() });
  if ('error' in context) return { response: await clinicError(context.error) };
  const { clinicId, userId } = context;
  const forbidden = await forbiddenIfMissingPermission(userId, clinicId, permission);
  if (forbidden || isAnotherClinic(requestedClinicId, clinicId)) return { response: await permissionError() };

  if (typeof amount_pesos === 'number') body.amount_cents = pesosToCents(amount_pesos);
  // The screen already sends the monthly amount. The assistant sends each payment and its frequency.
  const payment = zFixedCostForm.shape.frequency.safeParse(frequency);
  if (!payment.success) return { response: await fixedCostError('validation.invalid', 400) };
  if (typeof body.amount_cents === 'number') {
    body.amount_cents = toMonthlyCents(body.amount_cents, payment.data);
  }

  const result = schema.safeParse({ ...body, clinic_id: clinicId });
  if (!result.success) return { response: await fixedCostError(result.error.issues[0].message, 400) };

  const { id: _id, clinic_id: _clinicId, created_at: _createdAt, ...cost } = result.data;
  return { clinicId, sentId, cost };
}
