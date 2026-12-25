import React from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { zodResolver } from '@hookform/resolvers/zod'
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl'
import { useForm } from 'react-hook-form'
import { describe, expect, it, vi } from 'vitest'
import type { PatientOrigins } from '@/hooks/use-patients'
import { buildAcquisitionUpdate } from '@/lib/patients/acquisition'
import { translatePage } from '@/lib/patients/translated-page'
import type { Patient } from '@/lib/types'
import { zPatientForm, type ZPatientForm } from '@/lib/zod'
import en from '@/messages/en.json'
import es from '@/messages/es.json'
import { patientToFormValues } from '../patient-form-values'
import { PatientFormUnified } from './PatientFormUnified'
import { PatientOriginBadge } from './PatientOriginBadge'

// The shared setup mocks next-intl; here the real messages are under test
vi.unmock('next-intl')

// Only offers its options; search and creation are not under test
vi.mock('@/components/ui/select-with-create', () => ({
  SelectWithCreate: ({ options, onValueChange }: { options: Array<{ value: string; label: string }>; onValueChange: (value: string) => void }) => (
    <div>
      {options.map((option) => (
        <button key={option.value} type="button" onClick={() => onValueChange(option.value)}>
          {option.label}
        </button>
      ))}
    </div>
  ),
}))

const patient = (extra: Partial<Patient>) => ({ id: 'p1', first_name: 'Ana', last_name: 'Luz', ...extra }) as Patient

const origins: PatientOrigins = {
  campaigns: [
    { id: 'c1', name: 'Campaña Demo', is_active: true },
    { id: 'c2', name: 'Campaña vieja', is_active: false },
  ],
  platforms: [{ id: 'fb', name: 'facebook', display_name: 'Facebook' }],
  status: 'ready',
  createCampaign: vi.fn(),
}

interface FormProps {
  initial: Patient
  onSave: (data: ZPatientForm) => void
  offered?: Partial<PatientOrigins>
}

function Form({ initial, onSave, offered }: FormProps) {
  const form = useForm<ZPatientForm>({ resolver: zodResolver(zPatientForm), defaultValues: patientToFormValues(initial) })
  return (
    <form onSubmit={form.handleSubmit(onSave)}>
      <PatientFormUnified
        form={form}
        patients={[patient({ id: 'p1' }), patient({ id: 'p2', first_name: 'Beto', last_name: 'Sol' })]}
        origins={{ ...origins, ...offered }}
        patient={initial}
      />
      <button type="submit">GUARDAR</button>
    </form>
  )
}

const wrap = (node: React.ReactNode, locale: 'es' | 'en' = 'es') => (
  <NextIntlClientProvider locale={locale} messages={(locale === 'es' ? es : en) as unknown as AbstractIntlMessages} timeZone="America/Mexico_City">
    {node}
  </NextIntlClientProvider>
)

async function save(initial: Patient, steps: string[]) {
  const onSave = vi.fn()
  render(wrap(<Form initial={initial} onSave={onSave} />))
  steps.forEach((name) => fireEvent.click(screen.getByRole('button', { name })))
  fireEvent.click(screen.getByText('GUARDAR'))
  await waitFor(() => expect(onSave).toHaveBeenCalled())
  return buildAcquisitionUpdate(onSave.mock.calls[0][0])
}

describe('patient origin form', () => {
  it('saves an organic origin with its platform', async () => {
    expect(await save(patient({}), ['Vio tus redes o tu página, sin anuncio', 'Facebook'])).toMatchObject({
      acquisition_type: 'organic',
      platform_id: 'fb',
    })
  })

  it('saves direct only when it is chosen', async () => {
    expect(await save(patient({}), ['Llegó por su cuenta'])).toMatchObject({ acquisition_type: 'direct' })
  })

  it('does not invent an origin when nobody picks one', async () => {
    expect(await save(patient({}), [])).toEqual({})
  })

  it('drops the previous campaign when the origin changes', async () => {
    expect(await save(patient({ campaign_id: 'c1' }), ['Lo recomendó un paciente', 'Beto Sol'])).toMatchObject({
      acquisition_type: 'referral',
      referred_by_patient_id: 'p2',
      campaign_id: null,
    })
  })

  it('takes away an origin that was chosen by mistake', async () => {
    const onSave = vi.fn()
    render(wrap(<Form initial={patient({ acquisition_type: 'campaign', campaign_id: 'c1' })} onSave={onSave} />))
    fireEvent.click(screen.getByRole('button', { name: 'No se sabe' }))
    fireEvent.click(screen.getByText('GUARDAR'))

    await waitFor(() => expect(onSave).toHaveBeenCalled())
    expect(onSave.mock.calls[0][0]).toMatchObject({ acquisition_type: '', campaign_id: '' })
  })

  it('keeps the campaign when the same origin is clicked again', async () => {
    expect(await save(patient({ campaign_id: 'c1' }), ['Por un anuncio'])).toMatchObject({ campaign_id: 'c1' })
  })
})

// The sign next to its explanation is another one for each origin, and the change took the whole screen away
it('the origin changes with the page translated by the browser', async () => {
  const stopTranslating = translatePage()
  try {
    render(wrap(<Form initial={patient({})} onSave={vi.fn()} />))
    for (const name of ['Por un anuncio', 'Lo recomendó un paciente', 'Vio tus redes o tu página, sin anuncio', 'Llegó por su cuenta']) {
      await act(async () => { fireEvent.click(screen.getByRole('button', { name })) })
    }
    expect(screen.getByText('GUARDAR')).toBeTruthy()
  } finally {
    stopTranslating()
  }
})

describe('what the origin offers', () => {
  const open = (initial: Partial<Patient>, offered?: Partial<PatientOrigins>) =>
    render(wrap(<Form initial={patient(initial)} onSave={vi.fn()} offered={offered} />))
  const button = (name: string) => screen.queryByRole('button', { name })

  it('does not let a patient refer themself', () => {
    open({ acquisition_type: 'referral' })
    expect(button('Beto Sol')).toBeTruthy()
    expect(button('Ana Luz')).toBeNull()
  })

  it('keeps the campaign of the patient after it ended, and does not offer the others that ended', () => {
    open({ campaign_id: 'c9', campaign: { id: 'c9', name: 'Campaña de enero' } })
    expect(button('Campaña de enero')).toBeTruthy()
    expect(button('Campaña vieja')).toBeNull()
  })

  it('asks for the first campaign when there is none, without a way back to an empty list', () => {
    open({ acquisition_type: 'campaign' }, { campaigns: [] })
    expect(screen.getByLabelText(/Plataforma/)).toBeTruthy()
    expect(button('Cancelar')).toBeNull()
  })

  it('says that the lists are not available instead of asking to create one', () => {
    open({ acquisition_type: 'campaign' }, { campaigns: [], platforms: [], status: 'unavailable' })
    expect(screen.getByText(es.patients.origins_unavailable)).toBeTruthy()
    expect(button('Crear nueva campaña')).toBeNull()
  })
})

describe('patient origin badge', () => {
  const text = (extra: Partial<Patient>, locale: 'es' | 'en' = 'es') => {
    const { container, unmount } = render(wrap(<PatientOriginBadge patient={patient(extra)} />, locale))
    const content = container.textContent
    unmount()
    return content
  }

  it('shows the detail, and tells direct from not recorded', () => {
    expect(text({ campaign_id: 'c1', campaign: { id: 'c1', name: 'Campaña Demo' } })).toBe('Campaña Demo')
    expect(text({ platform_id: 'fb', platform: { id: 'fb', name: 'facebook', display_name: 'Facebook' } })).toBe('Facebook')
    expect(text({ acquisition_type: 'direct' })).toBe('Llegó por su cuenta')
    // Whoever books online with a single name has no last name
    const referrer = { id: 'p2', first_name: 'Madonna', last_name: null } as unknown as Patient
    expect(text({ referred_by_patient_id: 'p2', referred_by: referrer })).toBe('Lo recomendó Madonna')
    expect(text({})).toBe('No se sabe')
    expect(text({ acquisition_type: 'direct' }, 'en')).toBe('Came on their own')
    expect(text({}, 'en')).toBe('Not known')
  })
})
