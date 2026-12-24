import { normalizeSearchText } from '@/convex/treatmentList'

interface Person {
  first_name?: string | null
  last_name?: string | null
}

interface ListedPerson extends Person {
  id: string
  phone?: string | null
  email?: string | null
}

export function personName(person: Person | null | undefined): string {
  return [person?.first_name, person?.last_name].map((name) => name?.trim()).filter(Boolean).join(' ')
}

/** The patients to choose from. When two are called the same, the phone or the email says which is which */
export function toPatientOptions(patients: ListedPerson[]) {
  const names = patients.map((patient) => normalizeSearchText(personName(patient)))
  const once = new Set<string>()
  const repeated = new Set(names.filter((name) => once.has(name) || !once.add(name)))

  return patients.map((patient, index) => {
    const contact = repeated.has(names[index]) && (patient.phone || patient.email)
    return { value: patient.id, label: contact ? `${personName(patient)} (${contact})` : personName(patient) }
  })
}
