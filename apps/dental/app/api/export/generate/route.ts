/**
 * POST /api/export/generate: the whole workspace in one file.
 */
import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { z } from 'zod'
import { getCurrentUser } from '@/lib/auth/current-user'
import { exportWorkspace } from '@/lib/export/exporter'
import { readJson, validateSchema } from '@/lib/validation'
import { forbiddenIfMissingWorkspacePermission } from '@/lib/workspace-access'
import { recordTransfer } from '../activity'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

const requestSchema = z.object({ workspaceId: z.string().uuid() })

export async function POST(request: NextRequest) {
  const startedAt = Date.now()
  try {
    const { user } = await getCurrentUser(cookies())
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const body = await readJson(request)
    if ('error' in body) return body.error
    const parsed = validateSchema(requestSchema, body.data)
    if ('error' in parsed) return parsed.error
    const { workspaceId } = parsed.data
    const forbidden = await forbiddenIfMissingWorkspacePermission(user.id, workspaceId, 'export_import.export')
    if (forbidden) return forbidden

    const bundle = await exportWorkspace(workspaceId, { userId: user.id, userEmail: user.email ?? '' })
    const recordsByTable = bundle.metadata.recordCounts
    const totalRecords = Object.values(recordsByTable).reduce((sum, count) => sum + count, 0)
    await recordTransfer('export', workspaceId, user, { recordCount: totalRecords, tables: recordsByTable })
    return NextResponse.json({
      success: true,
      bundle,
      stats: { totalRecords, recordsByTable, exportDuration: Date.now() - startedAt },
    })
  } catch (error) {
    console.error('Export error:', error)
    return NextResponse.json({ error: 'Export failed' }, { status: 500 })
  }
}
