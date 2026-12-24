import { CLINIC_TIME_ZONE } from '@/lib/ai/data-tools/values'

/** Today in the clinic. Its evening is already tomorrow in UTC */
export const clinicToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: CLINIC_TIME_ZONE }).format(new Date())
