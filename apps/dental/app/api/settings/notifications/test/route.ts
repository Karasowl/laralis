import { NextResponse } from 'next/server'
import { CLINIC_TIME_ZONE } from '@/lib/ai/data-tools/values'
import { getConvexDocumentByLegacyId } from '@/lib/convex/server'
import { sendConfirmationEmail } from '@/lib/email/service'
import { clinicActor } from '@/lib/security/clinic-actor'
import { createClient } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

export async function POST() {
  const actor = await clinicActor('settings.edit')
  if ('error' in actor) return actor.error

  try {
    const [clinic, { data: session }] = await Promise.all([
      getConvexDocumentByLegacyId('clinics', actor.clinicId) as Promise<Record<string, string | null> | null>,
      createClient().auth.getUser(),
    ])
    const email = session.user?.email
    if (!email) return NextResponse.json({ error: 'User email not available' }, { status: 400 })

    const result = await sendConfirmationEmail({
      patientName: session.user?.user_metadata?.full_name || email.split('@')[0],
      patientEmail: email,
      clinicName: clinic?.name || 'Clinic',
      clinicPhone: clinic?.phone || undefined,
      clinicAddress: clinic?.address || undefined,
      serviceName: 'Test Appointment',
      appointmentDate: new Intl.DateTimeFormat('en-CA', { timeZone: CLINIC_TIME_ZONE }).format(new Date()),
      appointmentTime: '10:00',
      duration: 30,
      notes: 'Test email from settings',
    })
    if (!result.success) {
      return NextResponse.json({ error: result.error || 'Failed to send test email' }, { status: 500 })
    }
    return NextResponse.json({ success: true, messageId: result.messageId })
  } catch (error) {
    console.error('[settings/notifications/test] Unexpected error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
