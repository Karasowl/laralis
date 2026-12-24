import { NextRequest, NextResponse } from 'next/server'
import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs'
import { cookies } from 'next/headers'
import { resolveClinicContext } from '@/lib/clinic'
import { listConvexDocumentsByClinic } from '@/lib/convex/server';
import { shouldReturnConvexData } from '@/lib/data-backend';
import { forbiddenIfMissingPermission } from '@/lib/permissions';

export const dynamic = 'force-dynamic'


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
      const supplies = await listConvexDocumentsByClinic('supplies', clinicId)
      const totalSupplies = supplies.length
      const lowStock = supplies.filter((s: any) => {
        const stock = Number(s.current_stock ?? s.stock_quantity ?? 0)
        const min = Number(s.min_stock ?? s.min_stock_alert ?? 0)
        return stock <= min
      }).length
      const inventoryValue = supplies.reduce((sum: number, s: any) => {
        const stock = Number(s.current_stock ?? s.stock_quantity ?? 0)
        const unitCost = Number(s.unit_cost_cents ?? s.price_per_unit_cents ?? s.price_per_portion_cents ?? 0)
        return sum + (stock * unitCost)
      }, 0)

      return NextResponse.json({
        total: totalSupplies,
        lowStock,
        inventoryValue,
        trend: lowStock > 0 ? 'warning' : 'good',
        trendValue: lowStock
      })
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

    const totalSupplies = supplies?.length || 0
    const lowStock = supplies?.filter(s => {
      const stock = s.current_stock || 0
      const min = s.min_stock || 0
      return stock <= min
    }).length || 0

    // Calculate total inventory value
    const inventoryValue = supplies?.reduce((sum, s) => {
      return sum + ((s.current_stock || 0) * (s.unit_cost_cents || 0))
    }, 0) || 0

    return NextResponse.json({
      total: totalSupplies,
      lowStock,
      inventoryValue,
      trend: lowStock > 0 ? 'warning' : 'good',
      trendValue: lowStock
    })
  } catch (error) {
    console.error('Dashboard supplies error:', error)
    return NextResponse.json(
      { error: 'Failed to fetch supplies data' },
      { status: 500 }
    )
  }
}
