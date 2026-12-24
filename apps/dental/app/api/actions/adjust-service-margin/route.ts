/** Prices a service with a percentage over its cost. */
import { actionRoute } from '@/lib/ai/actions/api'

export const dynamic = 'force-dynamic'

export const POST = actionRoute('adjust_service_margin')
