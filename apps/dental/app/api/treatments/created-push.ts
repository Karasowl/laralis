import type { NextRequest } from 'next/server'
import { getPushNotificationServiceForRequest } from '@/lib/notifications/qa'

type Row = Record<string, any>

/** Tells the phones of the team about a new treatment. It is already saved, so a failure is only logged */
export async function pushTreatmentCreated(request: NextRequest, clinicId: string, treatmentId: string, patient: Row, service: Row) {
  try {
    const { attempted, sent, failed, skipped } = await getPushNotificationServiceForRequest(request).sendNotificationToClinic({
      clinicId,
      notificationType: 'treatment_created',
      payload: {
        title: 'Nuevo tratamiento',
        body: `${service.name} para ${[patient.first_name, patient.last_name].filter(Boolean).join(' ')}`,
        icon: '/icons/icon-192x192.png',
        url: '/treatments',
        tag: `treatment-created-${treatmentId}`,
      },
    })
    return { attempted, sent, failed, skipped }
  } catch (error) {
    console.warn('[treatments POST] Failed to send push notifications:', error)
    return undefined
  }
}
