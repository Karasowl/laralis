/**
 * POST /api/export/validate: says what a file has and whether it can be imported.
 */
import { NextRequest, NextResponse } from 'next/server'
import { countRows, findProblem, type ExportBundle } from '@/lib/export/bundle'
import { importRequest } from '../import-access'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function POST(request: NextRequest) {
  try {
    const received = await importRequest(request)
    if ('error' in received) return received.error
    const problem = findProblem(received.body)
    if (problem) return NextResponse.json({ valid: false, problem })

    const { metadata, data } = received.body as ExportBundle
    return NextResponse.json({
      valid: true,
      bundleInfo: {
        workspaceName: metadata.workspaceName ?? data.workspace.name,
        exportDate: metadata.exportDate,
        clinicNames: data.clinics.map(({ clinic }) => clinic.name),
        recordCounts: countRows(data.clinics),
      },
    })
  } catch (error) {
    console.error('Validation error:', error)
    return NextResponse.json({ error: 'Validation failed' }, { status: 500 })
  }
}
