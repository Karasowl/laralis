import { withPermission } from '@/lib/middleware/with-permission'
import { withRouteContext } from '@/lib/api/route-handler'
import { confirmArrivalInConvex } from '../../expense-records'

export const dynamic = 'force-dynamic'

/** Somebody says that a purchase that the daily job registered arrived, and its boxes enter the stock */
export const POST = withPermission('expenses.edit', async (request, { clinicId }) =>
  withRouteContext(request, () => confirmArrivalInConvex(request.nextUrl.pathname.split('/').at(-2)!, clinicId))
)
