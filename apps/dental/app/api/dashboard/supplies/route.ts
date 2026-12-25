import { NextRequest, NextResponse } from 'next/server'
import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs'
import { cookies } from 'next/headers'
import { resolveClinicContext } from '@/lib/clinic'
import { listConvexDocumentsByClinic } from '@/lib/convex/server';
import { shouldReturnConvexData } from '@/lib/data-backend';
import { forbiddenIfMissingPermission } from '@/lib/permissions';
import { stockStatus } from '@/app/supplies/components/supply-row';

export const dynamic = 'force-dynamic'

function summarizeSupplies(supplies: Record<string, any>[]) {
  const low = supplies.filter((supply) => stockStatus(supply) !== 'ok')
  const lowStock = low.length
  // The stock is counted in portions, and price_cents buys all the portions of one presentation
  const inventoryValue = supplies.reduce((sum, supply) => {
    const portions = Number(supply.portions) || 0
    const stock = Number(supply.stock_quantity) || 0
    return portions > 0 ? sum + ((Number(supply.price_cents) || 0) / portions) * stock : sum
  }, 0)

  return {
    total: supplies.length,
    lowStock,
    // With only one the notice says which one it is
    onlyLow: lowStock === 1 ? { name: String(low[0].name ?? '').trim(), stock: Number(low[0].stock_quantity) || 0 } : null,
    inventoryValue: Math.round(inventoryValue),
    trend: lowStock > 0 ? 'warning' : 'good',
    trendValue: lowStock,
  }
}

export async function GET(request: NextRequest) {
  try {
    const cookieStore = await cookies()
    const searchParams = request.nextUrl.searchParams
    const ctx = await resolveClinicContext({ requestedClinicId: searchParams.get('clinicId'), cookieStore })
    if ('error' in ctx) {
      return NextResponse.json({ error: ctx.error.message }, { status: ctx.error.status })
    }
    const { clinicId } = ctx
    const forbidden = await forbiddenIfMissingPermission(ctx.userId, clinicId, 'supplies.view')
    if (forbidden) return forbidden

    if (shouldReturnConvexData('dashboard')) {
      return NextResponse.json(summarizeSupplies(await listConvexDocumentsByClinic('supplies', clinicId)))
    }

    // Get supplies count and low stock items (Supabase path only — the client is
    // created here, never in convex mode, since createRouteHandlerClient throws when
    // the Supabase URL/key env vars are absent in a convex-only deployment).
    const supabase = createRouteHandlerClient({ cookies: () => cookieStore })
    const { data: supplies, error } = await supabase
      .from('supplies')
      .select('*')
      .eq('clinic_id', clinicId)

    if (error) throw error

    return NextResponse.json(summarizeSupplies(supplies || []))
  } catch (error) {
    console.error('Dashboard supplies error:', error)
    return NextResponse.json(
      { error: 'Failed to fetch supplies data' },
      { status: 500 }
    )
  }
}
