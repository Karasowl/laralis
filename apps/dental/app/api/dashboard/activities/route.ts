import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { cookies } from 'next/headers'
import { getTranslations } from 'next-intl/server'
import { resolveClinicContext } from '@/lib/clinic'
import { forbiddenIfMissingPermission } from '@/lib/permissions'
import { listConvexDocumentsByClinic } from '@/lib/convex/server';
import { shouldReturnConvexData } from '@/lib/data-backend';

export const dynamic = 'force-dynamic'


interface Activity {
  id: string;
  type: 'treatment' | 'patient' | 'expense';
  title: string;
  description: string;
  amount?: number | null;
  timestamp: string;
}

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams
    const cookieStore = cookies()
    const ctx = await resolveClinicContext({ requestedClinicId: searchParams.get('clinicId'), cookieStore })
    if ('error' in ctx) {
      return NextResponse.json({ error: ctx.error.message }, { status: ctx.error.status })
    }
    const { clinicId, userId } = ctx
    const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'financial_reports.view')
    if (forbidden) return forbidden

    const limit = parseInt(searchParams.get('limit') || '10')
    const t = await getTranslations('dashboardComponents.recentActivity.types')
    const treatmentTitle = (status: string | null | undefined) => {
      if (status === 'completed') return t('treatmentCompleted')
      if (status === 'cancelled') return t('treatmentCancelled')
      return t('treatmentRegistered')
    }

    // Fetch recent activities from different tables
    const activities: Activity[] = []

    if (shouldReturnConvexData('dashboard')) {
      const [treatments, services, patients, expenses] = await Promise.all([
        listConvexDocumentsByClinic('treatments', clinicId),
        listConvexDocumentsByClinic('services', clinicId),
        listConvexDocumentsByClinic('patients', clinicId),
        listConvexDocumentsByClinic('expenses', clinicId),
      ])

      const servicesMap = Object.fromEntries(services.map((s: any) => [s.id, s.name]))
      const patientsMap = Object.fromEntries(
        patients.map((p: any) => [p.id, `${p.first_name || ''} ${p.last_name || ''}`.trim()])
      )

      treatments
        .sort((a: any, b: any) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())
        .slice(0, 5)
        .forEach((treatment: any) => {
          const service = servicesMap[treatment.service_id] || t('unknownService')
          const patient = patientsMap[treatment.patient_id] || t('unknownPatient')
          activities.push({
            id: `treatment-${treatment.id}`,
            type: 'treatment',
            title: treatmentTitle(treatment.status),
            description: `${service} - ${patient}`,
            amount: treatment.price_cents,
            timestamp: treatment.created_at,
          })
        })

      patients
        .sort((a: any, b: any) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())
        .slice(0, 3)
        .forEach((patient: any) => {
          activities.push({
            id: `patient-${patient.id}`,
            type: 'patient',
            title: t('newPatient'),
            description: `${patient.first_name || ''} ${patient.last_name || ''}`.trim(),
            timestamp: patient.created_at,
          })
        })

      expenses
        .sort((a: any, b: any) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())
        .slice(0, 3)
        .forEach((expense: any) => {
          activities.push({
            id: `expense-${expense.id}`,
            type: 'expense',
            title: t('expenseRegistered'),
            description: expense.description,
            amount: expense.amount_cents,
            timestamp: expense.created_at,
          })
        })

      activities.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      return NextResponse.json(activities.slice(0, limit))
    }
    
    // Get recent treatments
    const { data: treatments } = await supabaseAdmin
      .from('treatments')
      .select('id, created_at, patient_id, service_id, status, price_cents')
      .eq('clinic_id', clinicId)
      .order('created_at', { ascending: false })
      .limit(5)
    const serviceIds = Array.from(new Set((treatments || []).map((t: any) => t.service_id).filter(Boolean)))
    const patientIds = Array.from(new Set((treatments || []).map((t: any) => t.patient_id).filter(Boolean)))
    let servicesMap: Record<string, string> = {}
    let patientsMap: Record<string, string> = {}
    if (serviceIds.length) {
      const { data: services } = await supabaseAdmin
        .from('services')
        .select('id, name')
        .in('id', serviceIds)
      servicesMap = Object.fromEntries((services || []).map((s: any) => [s.id, s.name]))
    }
    if (patientIds.length) {
      const { data: patients } = await supabaseAdmin
        .from('patients')
        .select('id, first_name, last_name')
        .in('id', patientIds)
      patientsMap = Object.fromEntries((patients || []).map((p: any) => [p.id, `${p.first_name || ''} ${p.last_name || ''}`.trim()]))
    }
    ;(treatments || []).forEach((treatment: any) => {
      const service = servicesMap[treatment.service_id] || t('unknownService')
      const patient = patientsMap[treatment.patient_id] || t('unknownPatient')
      activities.push({
        id: `treatment-${treatment.id}`,
        type: 'treatment',
        title: treatmentTitle(treatment.status),
        description: `${service} - ${patient}`,
        amount: treatment.price_cents,
        timestamp: treatment.created_at,
      })
    })

    // Get recent patients
    const { data: patients } = await supabaseAdmin
      .from('patients')
      .select('id, first_name, last_name, created_at')
      .eq('clinic_id', clinicId)
      .order('created_at', { ascending: false })
      .limit(3)

    patients?.forEach((patient: any) => {
      activities.push({
        id: `patient-${patient.id}`,
        type: 'patient',
        title: t('newPatient'),
        description: `${patient.first_name || ''} ${patient.last_name || ''}`.trim(),
        timestamp: patient.created_at,
      })
    })

    // Get recent expenses
    const { data: expenses } = await supabaseAdmin
      .from('expenses')
      .select('id, description, amount_cents, created_at')
      .eq('clinic_id', clinicId)
      .order('created_at', { ascending: false })
      .limit(3)

    expenses?.forEach((expense: any) => {
      activities.push({
        id: `expense-${expense.id}`,
        type: 'expense',
        title: t('expenseRegistered'),
        description: expense.description,
        amount: expense.amount_cents,
        timestamp: expense.created_at,
      })
    })

    // Sort all activities by timestamp
    activities.sort((a, b) => 
      new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    )

    // Return limited number of activities
    return NextResponse.json(activities.slice(0, limit))
  } catch (error) {
    console.error('Dashboard activities error:', error)
    return NextResponse.json(
      { error: 'Failed to fetch activities' },
      { status: 500 }
    )
  }
}

