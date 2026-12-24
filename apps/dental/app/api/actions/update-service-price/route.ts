/** Sets what the patient pays for a service. */
import { actionRoute } from '@/lib/ai/actions/api'

export const dynamic = 'force-dynamic'

export const POST = actionRoute('update_service_price')
