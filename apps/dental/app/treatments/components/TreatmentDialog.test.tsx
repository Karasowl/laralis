import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Treatment } from '@/hooks/use-treatments'
import type { IsAllowed } from '@/lib/patients/use-allowed'
import { TreatmentDialog } from './TreatmentDialog'

vi.mock('@/components/ui/select-with-create', () => ({
  SelectWithCreate: ({ value, options, canCreate, createLabel, disabled }: any) => (
    <div>
      <button type="button" disabled={disabled}>{options.find((option: any) => option.value === value)?.label}</button>
      {canCreate && <button type="button">{createLabel}</button>}
    </div>
  ),
}))
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic: { id: 'c1' } }) }))

const patient = { id: 'p1', first_name: 'Ana', last_name: 'Prueba' }
const service = { id: 's1', name: 'Limpieza' }
const treatment = {
  id: 't1', patient_id: 'p1', service_id: 's1', patient, service, status: 'pending',
  treatment_date: '2027-01-15', treatment_time: '10:00', minutes: 45, price_cents: 80000, margin_pct: 60,
  fixed_cost_per_minute_cents: 500, variable_cost_cents: 5000, notes: 'Alérgica al látex',
} as unknown as Treatment

const fetchMock = vi.fn(async () => new Response(JSON.stringify({ conflicts: [] })))

const open = (isAllowed: IsAllowed) => render(
  <TreatmentDialog
    target={{ kind: 'edit', treatment }}
    onClose={vi.fn()}
    clinicId="c1"
    patients={[patient] as never}
    services={[service] as never}
    loadingOptions={false}
    loadRelatedData={vi.fn()}
    isAllowed={isAllowed}
    onCreate={vi.fn()}
    onUpdate={vi.fn()}
  />
)

beforeEach(() => {
  fetchMock.mockClear()
  vi.stubGlobal('fetch', fetchMock)
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
})
afterEach(() => vi.unstubAllGlobals())

describe('an appointment opened from the calendar', () => {
  it('can be changed by whoever has permission', async () => {
    open(() => true)

    expect(await screen.findByRole('dialog', { name: 'treatments.editTreatment' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'common.save' })).toBeDefined()
    expect((document.getElementById('treatment-sale_price') as HTMLInputElement).matches(':disabled')).toBe(false)
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
  })

  it('can only be read by whoever may not change it', async () => {
    open((permission) => permission !== 'treatments.edit')

    expect(await screen.findByRole('dialog', { name: 'treatments.treatmentDetails' })).toBeDefined()
    expect(screen.queryByRole('button', { name: 'common.save' })).toBeNull()
    expect(screen.getByDisplayValue('Alérgica al látex')).toBeDefined()
    for (const field of ['treatment_date', 'minutes', 'sale_price', 'notes']) {
      expect(document.getElementById(`treatment-${field}`)?.matches(':disabled')).toBe(true)
    }

    // Asking who else has that hour also needs the permission, and would only fail
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)))
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('closes without asking, because nothing could change', async () => {
    const onClose = vi.fn()
    render(
      <TreatmentDialog
        target={{ kind: 'edit', treatment }} onClose={onClose} patients={[]} services={[]} loadingOptions={false}
        loadRelatedData={vi.fn()} isAllowed={() => false} onCreate={vi.fn()} onUpdate={vi.fn()}
      />
    )
    fireEvent.keyDown(await screen.findByRole('dialog'), { key: 'Escape' })

    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

describe('a new treatment', () => {
  const openNew = (isAllowed: IsAllowed) => render(
    <TreatmentDialog
      target={{ kind: 'create', values: {} }} onClose={vi.fn()} patients={[]} services={[]} loadingOptions={false}
      loadRelatedData={vi.fn()} isAllowed={isAllowed} onCreate={vi.fn()} onUpdate={vi.fn()}
    />
  )

  it('lets the owner add the patient and the service that are missing', async () => {
    openNew(() => true)

    expect(await screen.findByRole('button', { name: 'patients.addPatient' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'services.addService' })).toBeDefined()
  })

  it('does not offer to add a service to whoever may not, like the doctor or the reception', async () => {
    openNew((permission) => permission !== 'services.create')

    expect(await screen.findByRole('button', { name: 'patients.addPatient' })).toBeDefined()
    expect(screen.queryByRole('button', { name: 'services.addService' })).toBeNull()
  })
})
