/**
 * Clinic Data Export API
 *
 * Flexible endpoint to export clinic data for external AI integration.
 * Supports three export types:
 * - snapshot: Optimized for AI (~100KB) - includes analytics
 * - full: Complete data (~5MB) - all records from all tables
 * - both: Combines snapshot + full data
 *
 * QA route contract: @qa-context-route clinicActor checks the clinic and export_import.export.
 *
 * @example GET /api/clinic/:clinicId/export?type=snapshot
 * @example GET /api/clinic/:clinicId/export?type=full
 * @example GET /api/clinic/:clinicId/export?type=both&period=60
 */

import { NextRequest, NextResponse } from 'next/server'
import { ClinicSnapshotService } from '@/lib/ai/ClinicSnapshotService'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { getConvexDocumentByLegacyId } from '@/lib/convex/server'
import { clinicActor } from '@/lib/security/clinic-actor'
import { countExportRecords, loadFullClinicData, type FullExportData } from '@/lib/export/clinic-ai-export'

interface ExportMetadata {
  version: string
  exportDate: string
  clinicId: string
  clinicName: string
  exportType: 'snapshot' | 'full' | 'both'
  period?: number
  recordCounts: Record<string, number>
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
    const period = Number.parseInt(searchParams.get('period') || '30', 10)

    // Validate export type
    if (!['snapshot', 'full', 'both'].includes(exportType)) {
      return NextResponse.json(
        { error: 'Invalid export type. Use: snapshot, full, or both' },
        { status: 400 }
      )
    }
    if (!(period >= 1 && period <= 366)) {
      return NextResponse.json({ error: 'Invalid period. Use a number of days from 1 to 366' }, { status: 400 })
    }

    const actor = await clinicActor('export_import.export', clinicId)
    if ('error' in actor) return actor.error

    const clinic = (await getConvexDocumentByLegacyId('clinics', clinicId)) as { name?: string } | null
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
      const fullData = await loadFullClinicData(clinicId)
      response.data = fullData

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
      { error: 'Failed to export clinic data' },
      { status: 500 }
    )
  }
}
