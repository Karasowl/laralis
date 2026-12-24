/**
 * The notification settings of the current clinic.
 */

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { decodeConvexValue, getConvexDocumentByLegacyId, patchConvexDocumentByLegacyId } from '@/lib/convex/server';
import { mergeSettings, visibleSettings } from '@/lib/notifications/settings';
import { clinicActor } from '@/lib/security/clinic-actor';
import { readJson } from '@/lib/validation';

export const dynamic = 'force-dynamic';

const whatsappProviderSchema = z.enum(['twilio', '360dialog', 'dialog360']);

// WhatsApp settings schema
const whatsappSettingsSchema = z.object({
  enabled: z.boolean(),
  provider: whatsappProviderSchema,
  twilio_account_sid: z.string().optional(),
  twilio_auth_token: z.string().optional(),
  twilio_phone_number: z.string().optional(),
  dialog360_api_key: z.string().optional(),
  default_country_code: z.string(),
  send_confirmations: z.boolean(),
  send_reminders: z.boolean(),
  reminder_hours_before: z.number().optional(),
}).optional();

// SMS patient settings schema - all fields optional for flexibility
const smsPatientSettingsSchema = z.object({
  on_treatment_created: z.boolean().optional(),
  on_treatment_updated: z.boolean().optional(),
  reminder_24h: z.boolean().optional(),
  reminder_2h: z.boolean().optional(),
}).optional();

// SMS staff settings schema - all fields optional for flexibility
const smsStaffSettingsSchema = z.object({
  enabled: z.boolean().optional(),
  phone: z.string().optional(),
  extra_phone: z.string().optional(),
  on_treatment_created: z.boolean().optional(),
  on_treatment_updated: z.boolean().optional(),
  reminder_24h: z.boolean().optional(),
  reminder_2h: z.boolean().optional(),
}).optional();

// SMS settings schema - flexible to accept both old and new formats
const smsSettingsSchema = z.object({
  enabled: z.boolean().optional(),
  default_country_code: z.string().optional(),
  provider: z.enum(['twilio']).optional(),
  twilio_account_sid: z.string().optional(),
  twilio_auth_token: z.string().optional(),
  twilio_phone_number: z.string().optional(),
  // New format fields
  patient: smsPatientSettingsSchema,
  staff: smsStaffSettingsSchema,
  // Legacy format fields (for backwards compatibility)
  send_confirmations: z.boolean().optional(),
  send_reminders: z.boolean().optional(),
  reminder_hours_before: z.number().optional(),
}).optional();

const notificationSettingsSchema = z.object({
  email_enabled: z.boolean(),
  confirmation_enabled: z.boolean(),
  reminder_enabled: z.boolean(),
  reminder_hours_before: z.number().min(1).max(168), // 1 hour to 1 week
  sender_name: z.string().max(100).nullable(),
  reply_to_email: z.string().email().nullable().or(z.literal('')),
  whatsapp: whatsappSettingsSchema,
  sms: smsSettingsSchema,
});

async function readSettings(clinicId: string): Promise<unknown> {
  const clinic = (await getConvexDocumentByLegacyId('clinics', clinicId)) as Record<string, unknown> | null;
  if (!clinic) throw new Error('Clinic not found');
  return decodeConvexValue(clinic.notification_settings);
}

export async function GET() {
  try {
    const actor = await clinicActor('settings.view');
    if ('error' in actor) return actor.error;
    return NextResponse.json({ data: visibleSettings(await readSettings(actor.clinicId)) });
  } catch (error) {
    console.error('[settings/notifications][GET] Unexpected error:', error);
    return NextResponse.json({ error: 'Failed to load notification settings' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const actor = await clinicActor('settings.edit');
    if ('error' in actor) return actor.error;
    const body = await readJson(request);
    if ('error' in body) return body.error;
    const parsed = notificationSettingsSchema.safeParse(body.data);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid settings', details: parsed.error.flatten() }, { status: 400 });
    }

    const settings = { ...parsed.data, reply_to_email: parsed.data.reply_to_email || null };
    if (settings.whatsapp?.provider === 'dialog360') settings.whatsapp.provider = '360dialog';
    // The column also holds what this screen does not show, and that has to stay.
    await patchConvexDocumentByLegacyId('clinics', actor.clinicId, {
      notification_settings: mergeSettings(await readSettings(actor.clinicId), settings),
      updated_at: new Date().toISOString(),
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[settings/notifications][PUT] Unexpected error:', error);
    return NextResponse.json({ error: 'Failed to save notification settings' }, { status: 500 });
  }
}
