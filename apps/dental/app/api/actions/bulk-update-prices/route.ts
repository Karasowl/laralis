/** Raises or lowers several prices at once. */
import { actionRoute } from '@/lib/ai/actions/api'

export const dynamic = 'force-dynamic'

export const POST = actionRoute('bulk_update_prices')
