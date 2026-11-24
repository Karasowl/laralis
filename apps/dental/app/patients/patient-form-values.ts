import type { Patient } from '@/lib/types'
import type { ZPatientForm } from '@/lib/zod'

/** Form values to edit an existing patient */
export function patientToFormValues(patient: Patient): ZPatientForm {
  return {
    first_name: patient.first_name || '',
    last_name: patient.last_name || '',
    email: patient.email || '',
    phone: patient.phone || '',
    birth_date: patient.birth_date || '',
    first_visit_date: patient.first_visit_date || '',
    gender: (patient.gender || '') as ZPatientForm['gender'],
    address: patient.address || '',
    city: patient.city || '',
    postal_code: patient.postal_code || '',
    notes: patient.notes || '',
    referred_by_patient_id: patient.referred_by_patient_id || '',
    campaign_id: patient.campaign_id || '',
    platform_id: patient.platform_id || '',
    // Only the stored value: an inferred one must not be saved unless the user picks it
    acquisition_type: patient.acquisition_type || '',
  }
}
