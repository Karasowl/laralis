/** Services that leave less than a percentage over their cost. Saves nothing. */
import { actionRoute } from '@/lib/ai/actions/api'

export const dynamic = 'force-dynamic'

export const POST = actionRoute('identify_underperforming_services')
