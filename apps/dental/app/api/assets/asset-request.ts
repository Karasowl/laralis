import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { getTranslations } from 'next-intl/server';
import type { z } from 'zod';
import { resolveClinicContext } from '@/lib/clinic';
import { pesosToCents } from '@/lib/money';
import { forbiddenIfMissingPermission, type Permission } from '@/lib/permissions';
import { readJson } from '@/lib/validation';
import type { zAsset } from '@/lib/zod';
import { clinicError, isAnotherClinic, permissionError } from './clinic-error';

/** Answer with a text that the screen can show as it comes */
export async function assetError(key: string, status: number) {
  const message = (await getTranslations())(key);
  return NextResponse.json({ error: message, message }, { status });
}

/**
 * Checks who sends an asset and what it holds. The screen says its clinic in the body, because the
 * cookie may already be the one of another open tab.
 */
export async function readAssetRequest<T extends Partial<z.output<typeof zAsset>>>(
  request: NextRequest,
  permission: Permission,
  schema: z.ZodType<T, z.ZodTypeDef, unknown>
) {
  const bodyResult = await readJson(request);
  if ('error' in bodyResult) return { response: bodyResult.error };
  const { id: sentId, purchase_price_pesos, ...body } = bodyResult.data as Record<string, unknown>;

  const requestedClinicId = typeof body.clinic_id === 'string'
    ? body.clinic_id
    : request.nextUrl.searchParams.get('clinicId');
  const context = await resolveClinicContext({ requestedClinicId, cookieStore: cookies() });
  if ('error' in context) return { response: await clinicError(context.error) };
  const { clinicId, userId } = context;
  const forbidden = await forbiddenIfMissingPermission(userId, clinicId, permission);
  if (forbidden || isAnotherClinic(requestedClinicId, clinicId)) return { response: await permissionError() };

  if (typeof purchase_price_pesos === 'number') body.purchase_price_cents = pesosToCents(purchase_price_pesos);
  const result = schema.safeParse({ ...body, clinic_id: clinicId });
  if (!result.success) return { response: await assetError(result.error.issues[0].message, 400) };

  const { id: _id, created_at: _createdAt, updated_at: _updatedAt, ...asset } = result.data;
  return { clinicId, sentId, asset };
}
