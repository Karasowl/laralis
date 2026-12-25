/**
 * GET /api/snapshots - Backups of the current clinic, newest first
 * POST /api/snapshots - Create one. Only the owner
 */
import { NextRequest, NextResponse } from 'next/server'
import { listConvexDocumentsByClinic } from '@/lib/convex/server'
import { createBackup, toStoredRow } from '@/lib/snapshots'
import { backupAccess, backupFailure, describeBackup } from './access'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function GET(request: NextRequest) {
  try {
    const access = await backupAccess('export_import.export', {
      requestedClinicId: request.nextUrl.searchParams.get('clinicId'),
    })
    if ('error' in access) return access.error

    const documents = (await listConvexDocumentsByClinic('clinic_snapshots', access.clinicId)) as Array<Record<string, unknown>>
    const snapshots = documents
      .map(toStoredRow)
      .filter((snapshot) => snapshot.status === 'completed')
      .sort((left, right) => String(right.created_at).localeCompare(String(left.created_at)))
      .map(describeBackup)
    return NextResponse.json({ snapshots, totalCount: snapshots.length, canManage: access.isOwner })
  } catch (error) {
    return backupFailure('list', error)
  }
}

export async function POST(request: NextRequest) {
  try {
    const access = await backupAccess('export_import.export', {
      requestedClinicId: request.nextUrl.searchParams.get('clinicId'),
      ownerOnly: true,
    })
    if ('error' in access) return access.error

    const { clinicId, userId, userEmail } = access
    const { snapshotId, stats } = await createBackup(clinicId, { type: 'manual', userId, userEmail })
    return NextResponse.json({ success: true, snapshotId, stats }, { status: 201 })
  } catch (error) {
    return backupFailure('create', error)
  }
}
