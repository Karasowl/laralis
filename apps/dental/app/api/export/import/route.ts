/**
 * POST /api/export/import: creates a workspace of the person with the content of a file.
 */
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { findProblem, type ExportBundle } from '@/lib/export/bundle'
import { importWorkspace } from '@/lib/export/importer'
import { validateSchema } from '@/lib/validation'
import { recordTransfer } from '../activity'
import { importRequest } from '../import-access'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

const requestSchema = z.object({
  bundle: z.unknown(),
  /** Checks the file and the permission without creating anything. */
  options: z.object({ dryRun: z.boolean().optional() }).optional(),
})

export async function POST(request: NextRequest) {
  try {
    const received = await importRequest(request)
    if ('error' in received) return received.error
    const parsed = validateSchema(requestSchema, received.body)
    if ('error' in parsed) return parsed.error
    const problem = findProblem(parsed.data.bundle)
    if (problem) return NextResponse.json({ success: false, error: 'Invalid file', code: problem }, { status: 422 })
    if (parsed.data.options?.dryRun) return NextResponse.json({ success: true, recordsImported: {} })

    const { user } = received
    const bundle = parsed.data.bundle as ExportBundle
    const result = await importWorkspace(bundle, user.id)
    await recordTransfer('import', result.workspaceId, user, {
      originalWorkspaceId: bundle.metadata.workspaceId ?? null,
      recordsImported: result.recordsImported,
    })
    return NextResponse.json({ success: true, ...result })
  } catch (error) {
    console.error('Import error:', error)
    return NextResponse.json({ success: false, error: 'Import failed' }, { status: 500 })
  }
}
