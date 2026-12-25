/**
 * GET /api/snapshots/[snapshotId] - Download a backup, or only its details with ?metadata=true
 * DELETE /api/snapshots/[snapshotId] - Delete it. Only the owner
 */
import { NextRequest, NextResponse } from 'next/server'
import { downloadConvexStorageObject } from '@/lib/convex/server'
import { backupPath, deleteBackup, DEFAULT_STORAGE_CONFIG } from '@/lib/snapshots'
import { backupAccess, backupFailure, describeBackup, findBackup } from '../access'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type Params = { params: { snapshotId: string } }

export async function GET(request: NextRequest, { params }: Params) {
  try {
    const access = await backupAccess('export_import.export', {
      requestedClinicId: request.nextUrl.searchParams.get('clinicId'),
    })
    if ('error' in access) return access.error
    const found = await findBackup(params.snapshotId, access.clinicId)
    if ('error' in found) return found.error

    const { snapshot } = found
    if (request.nextUrl.searchParams.get('metadata') === 'true') {
      return NextResponse.json(describeBackup(snapshot))
    }

    const file = await downloadConvexStorageObject(
      DEFAULT_STORAGE_CONFIG.bucketName,
      backupPath(access.clinicId, snapshot.id)
    )
    if (!file) {
      return NextResponse.json({ error: 'Snapshot file not found in storage', code: 'FILE_MISSING' }, { status: 404 })
    }
    return new NextResponse(Buffer.from(file), {
      headers: {
        'Content-Type': 'application/gzip',
        'Content-Disposition': `attachment; filename="snapshot-${snapshot.id}.json.gz"`,
        'Content-Length': String(file.length),
        'X-Snapshot-Checksum': String(snapshot.checksum),
      },
    })
  } catch (error) {
    return backupFailure('download', error)
  }
}

export async function DELETE(request: NextRequest, { params }: Params) {
  try {
    const access = await backupAccess('export_import.import', {
      requestedClinicId: request.nextUrl.searchParams.get('clinicId'),
      ownerOnly: true,
    })
    if ('error' in access) return access.error
    const found = await findBackup(params.snapshotId, access.clinicId)
    if ('error' in found) return found.error

    await deleteBackup(found.snapshot)
    return NextResponse.json({ success: true, deletedId: found.snapshot.id })
  } catch (error) {
    return backupFailure('delete', error)
  }
}
