/**
 * When a contact counts as a patient. Registering them is not enough: they convert on the day of
 * their first completed treatment, the same day they count as a new patient.
 */

interface ConversionLead {
  status?: string | null
  converted_patient_id?: string | null
  phone?: string | null
}

interface ConversionPatient {
  id?: string | null
  phone?: string | null
}

/** Last ten digits: the same number is stored with and without the country code. */
const phoneKey = (phone: string | null | undefined) => {
  const digits = String(phone || '').replace(/\D/g, '')
  return digits.length >= 10 ? digits.slice(-10) : null
}

export function createLeadConversion(patients: ConversionPatient[], firstDateByPatient: Map<string, string>) {
  const known = new Set(patients.map(patient => String(patient.id)))
  const firstDateByPhone = new Map<string, string>()
  for (const patient of patients) {
    const phone = phoneKey(patient.phone)
    const first = firstDateByPatient.get(String(patient.id))
    if (phone && first && first < (firstDateByPhone.get(phone) ?? '9999')) firstDateByPhone.set(phone, first)
  }

  /**
   * Day (YYYY-MM-DD) they first came, as the patient they were registered as. Without that link,
   * or when that patient was deleted, whoever has the same phone.
   */
  const cameOn = (lead: ConversionLead): string | null => {
    const patientId = String(lead.converted_patient_id)
    const first = known.has(patientId) ? firstDateByPatient.get(patientId) : firstDateByPhone.get(phoneKey(lead.phone) ?? '')
    return first ?? null
  }

  return {
    cameOn,
    /** Every number that writes is saved as a lead, also the patient who confirms a date. */
    isLead: (lead: ConversionLead, day: string): boolean => {
      const firstVisit = cameOn(lead)
      return lead.status === 'converted' || Boolean(lead.converted_patient_id) || !firstVisit || firstVisit >= day
    },
    /** Old rows say that they converted, but not which patient they are. Those stay as they were marked. */
    isConverted: (lead: ConversionLead): boolean =>
      cameOn(lead) !== null || (lead.status === 'converted' && !lead.converted_patient_id),
  }
}
