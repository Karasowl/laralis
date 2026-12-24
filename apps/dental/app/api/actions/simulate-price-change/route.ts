/** What a price change would do. Saves nothing. */
import { actionRoute } from '@/lib/ai/actions/api'

export const dynamic = 'force-dynamic'

export const POST = actionRoute('simulate_price_change')
