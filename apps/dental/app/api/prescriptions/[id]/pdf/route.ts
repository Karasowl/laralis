import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { resolveClinicContext } from '@/lib/clinic'
import { attachmentHeader } from '@/lib/pdf/attachment-header'
import { generatePrescriptionPDF } from '@/lib/pdf/prescription-pdf'
import { forbiddenIfMissingPermission } from '@/lib/permissions'
import { prescriptionNotFound } from '../../errors'
import { readStore, writeStore } from '../../store'

export const dynamic = 'force-dynamic'

interface RouteParams {
  params: Promise<{ id: string }>
}

/** Says when it was last downloaded. The person waits for the file, not for this note */
async function markAsDownloaded(id: string) {
  try {
    await writeStore().markPdfGenerated(id)
  } catch (error) {
    console.error('[Prescription PDF] Could not save when it was generated:', error)
  }
}

/**
 * GET /api/prescriptions/[id]/pdf
 * Generate and download PDF for a prescription
 */
export async function GET(
  request: NextRequest,
  { params }: RouteParams
): Promise<NextResponse> {
  try {
    const cookieStore = await cookies()
    const searchParams = request.nextUrl.searchParams
    const { id } = await params

    const clinicContext = await resolveClinicContext({
      requestedClinicId: searchParams.get('clinicId'),
      cookieStore,
    })

    if ('error' in clinicContext) {
      return NextResponse.json(
        { error: clinicContext.error.message },
        { status: clinicContext.error.status }
      )
    }

    const { clinicId, userId } = clinicContext
    const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'prescriptions.print')
    if (forbidden) return forbidden

    const store = readStore()
    const [prescription, clinic] = await Promise.all([
      store.getPrescription(id, clinicId),
      store.getClinic(clinicId),
    ])
    if (!prescription) return prescriptionNotFound()

    const pdf = await generatePrescriptionPDF(
      prescription,
      clinic?.name || 'Clínica Dental',
      clinic?.address,
      clinic?.phone
    )
    await markAsDownloaded(id)

    return new NextResponse(new Uint8Array(pdf), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': attachmentHeader(
          `receta-${prescription.prescription_number ?? prescription.prescription_date}.pdf`
        ),
        'Content-Length': pdf.length.toString(),
      },
    })
  } catch (error) {
    console.error('[Prescription PDF] Error generating:', error)
    return NextResponse.json({ error: 'Failed to generate PDF' }, { status: 500 })
  }
}
