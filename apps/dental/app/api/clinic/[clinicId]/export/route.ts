/**
 * Clinic Data Export API
 *
 * Flexible endpoint to export clinic data for external AI integration.
 * Supports three export types:
 * - snapshot: Optimized for AI (~100KB) - includes analytics
 * - full: Complete data (~5MB) - all records from all tables
 * - both: Combines snapshot + full data
 *
 * @example GET /api/clinic/:clinicId/export?type=snapshot
 * @example GET /api/clinic/:clinicId/export?type=full
 * @example GET /api/clinic/:clinicId/export?type=both&period=60
 */

import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { ClinicSnapshotService } from '@/lib/ai/ClinicSnapshotService'
import { resolveClinicContext } from '@/lib/clinic'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { forbiddenIfMissingPermission } from '@/lib/permissions'
import { ClinicReader } from '@/lib/export/clinic-reader'
import { countExportRecords, loadFullClinicData, type FullExportData } from '@/lib/export/clinic-ai-export'

interface ExportMetadata {
  version: string
  exportDate: string
  clinicId: string
  clinicName: string
  exportType: 'snapshot' | 'full' | 'both'
  period?: number
  recordCounts: Record<string, number>
  warnings?: string[]
}

interface ExportResponse {
  metadata: ExportMetadata
  snapshot?: unknown // ClinicSnapshot for AI
  data?: FullExportData // Full records
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ clinicId: string }> }
) {
  try {
    const { clinicId } = await params
    const searchParams = request.nextUrl.searchParams
    const exportType = (searchParams.get('type') || 'snapshot') as 'snapshot' | 'full' | 'both'
    const period = parseInt(searchParams.get('period') || '30', 10)

    // Validate export type
    if (!['snapshot', 'full', 'both'].includes(exportType)) {
      return NextResponse.json(
        { error: 'Invalid export type. Use: snapshot, full, or both' },
        { status: 400 }
      )
    }

    // Verify authentication and clinic access using the standard pattern
    const cookieStore = await cookies()
    const clinicContext = await resolveClinicContext({
      requestedClinicId: clinicId,
      cookieStore,
    })

    if ('error' in clinicContext) {
      return NextResponse.json(
        { error: clinicContext.error.message },
        { status: clinicContext.error.status }
      )
    }

    // Verify the requested clinicId matches the resolved one
    if (clinicContext.clinicId !== clinicId) {
      return NextResponse.json(
        { error: 'Access denied to this clinic' },
        { status: 403 }
      )
    }

    const forbidden = await forbiddenIfMissingPermission(
      clinicContext.userId,
      clinicContext.clinicId,
      'export_import.export'
    )
    if (forbidden) return forbidden

    const clinic = await new ClinicReader(clinicId).clinic()
    if (!clinic) throw new Error('Clinic not found in the data backend')

    // Initialize response
    const response: ExportResponse = {
      metadata: {
        version: '1.0.0',
        exportDate: new Date().toISOString(),
        clinicId,
        clinicName: clinic.name || clinicId,
        exportType,
        period,
        recordCounts: {}
      }
    }

    // Generate snapshot if needed
    if (exportType === 'snapshot' || exportType === 'both') {
      const snapshotService = new ClinicSnapshotService()
      const snapshot = await snapshotService.getFullSnapshot(supabaseAdmin, clinicId, {
        period,
        forceRefresh: true
      })
      response.snapshot = snapshot

      // Update record counts from snapshot
      response.metadata.recordCounts.patients_summary = snapshot.data?.patients?.total || 0
      response.metadata.recordCounts.treatments_summary = snapshot.data?.treatments?.total || 0
      response.metadata.recordCounts.services_summary = snapshot.data?.services?.total || 0
    }

    // Generate full data if needed
    if (exportType === 'full' || exportType === 'both') {
      const { data: fullData, warnings } = await loadFullClinicData(clinicId)
      response.data = fullData
      if (warnings.length > 0) response.metadata.warnings = warnings

      response.metadata.recordCounts = {
        ...response.metadata.recordCounts,
        ...countExportRecords(fullData),
      }
    }

    // Return with appropriate headers for download
    const filename = `clinic-export-${clinicId.slice(0, 8)}-${exportType}-${new Date().toISOString().slice(0, 10)}.json`

    const pretty = searchParams.get('pretty') === '1'

    return new NextResponse(JSON.stringify(response, null, pretty ? 2 : 0), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'X-Export-Type': exportType,
        'X-Record-Count': Object.values(response.metadata.recordCounts).reduce((a, b) => a + b, 0).toString()
      }
    })

  } catch (error) {
    console.error('[Clinic Export] Error:', error)
    return NextResponse.json(
      { error: 'Failed to export clinic data', details: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    )
  }
}
