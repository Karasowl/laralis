/** GET /api/snapshots/discover - Tables that a backup of this clinic includes, with their rows today */
import { NextRequest, NextResponse } from 'next/server'
import { BACKUP_TABLES, readClinicRows } from '@/lib/snapshots'
import { backupAccess, backupFailure } from '../access'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  try {
    const access = await backupAccess('export_import.export', {
      requestedClinicId: request.nextUrl.searchParams.get('clinicId'),
    })
    if ('error' in access) return access.error

    const rows = await readClinicRows(access.clinicId, BACKUP_TABLES)
    const tables = Object.entries(rows).map(([name, list]) => ({ name, recordCount: list.length }))
    return NextResponse.json({ tables, summary: { totalTables: tables.length } })
  } catch (error) {
    return backupFailure('discover', error)
  }
}
