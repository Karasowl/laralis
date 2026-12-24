import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SelectOption } from '@/components/ui/select-with-create'
import type { Service, Treatment } from '@/hooks/use-treatments'
import { TreatmentDialog, type TreatmentDialogTarget } from './TreatmentDialog'

vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic: { id: 'c1' } }) }))

/** What the wizard of the services says when it ends. It has screens of its own, which are not under test here */
let wizard: { onValueChange: (value: string) => void; onCreatedOption: (option: SelectOption) => void }
vi.mock('@/components/ui/select-with-create', async (importOriginal) => {
  const { SelectWithCreate } = await importOriginal<typeof import('@/components/ui/select-with-create')>()
  return {
    SelectWithCreate: (props: any) => {
      if (props.createMode !== 'serviceWizard') return <SelectWithCreate {...props} />
      wizard = props
      return <p data-testid="service">{props.value}</p>
    },
  }
})

const luis = { id: 'p2', first_name: 'Luis', last_name: 'Prueba' }
const cleaning = { id: 's1', name: 'Limpieza', est_minutes: 30, price_cents: 60000 } as unknown as Service
const crown = { id: 's9', name: 'Corona', est_minutes: 90, price_cents: 450000 } as unknown as Service
const newOne: TreatmentDialogTarget = { kind: 'create', values: {} }
const editOf = (service: Service): TreatmentDialogTarget => ({
  kind: 'edit',
  treatment: {
    id: 't2', patient_id: 'p2', patient: luis, service_id: service.id, service, status: 'pending',
    treatment_date: '2026-03-10', minutes: 45, price_cents: 80000, pending_balance_cents: 30000,
  } as unknown as Treatment,
})

/** Each patient that was sent, until the test says how it ended */
let sent: { body: Record<string, string>; answer: (patient: object) => void; lose: () => void }[]
const loadRelatedData = vi.fn(async () => ({ services: [cleaning, crown] }))
const dialog = (target: TreatmentDialogTarget | null) => (
  <TreatmentDialog
    target={target} onClose={vi.fn()} clinicId="c1" patients={[luis] as never} services={[cleaning]} loadingOptions={false}
    loadRelatedData={loadRelatedData} isAllowed={() => true} onCreate={vi.fn()} onUpdate={vi.fn()}
  />
)

beforeEach(() => {
  sent = []
  vi.stubGlobal('fetch', (_path: string, { body }: { body: string }) => new Promise<Response>((resolve, reject) => {
    sent.push({
      body: JSON.parse(body),
      answer: (patient) => resolve(new Response(JSON.stringify({ data: patient }))),
      lose: () => reject(new TypeError('Failed to fetch')),
    })
  }))
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  Element.prototype.scrollIntoView = () => {}
})
afterEach(() => vi.unstubAllGlobals())

const patientPicker = () => within(document.getElementById('treatment-patient_id')!).getByRole('combobox')
const box = (name: string) => (document.getElementById(name) as HTMLInputElement).value
const write = (name: string, value: string) => fireEvent.change(document.getElementById(name)!, { target: { value } })
const openQuickWindow = async () => {
  fireEvent.click(patientPicker())
  fireEvent.keyDown(await screen.findByRole('menuitem', { name: 'patients.addPatient' }), { key: 'Enter' })
  await screen.findByRole('dialog', { name: 'patients.create_title' })
}
const closeQuickWindow = () => fireEvent.click(screen.getByRole('button', { name: 'cancel' }))
/** What was sent when Create was pressed, and how to answer it */
const create = async (firstName: string, lastName: string) => {
  write('first_name', firstName)
  write('last_name', lastName)
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'create' })) })
  return sent[sent.length - 1]
}
const loseAnswer = ({ lose }: typeof sent[number]) => act(async () => lose())

// The server corrects who it saved when the same id comes again, and adds another one when it does not
describe('a patient added from the form of a treatment, whose answer got lost', () => {
  it('is still the same one when their name is corrected before trying again', async () => {
    render(dialog(newOne))
    await openQuickWindow()
    const first = await create('Rosita', 'Mal')
    await loseAnswer(first)
    const second = await create('Rosita', 'Bien')

    expect(first.body.request_id).toEqual(expect.any(String))
    expect(second.body).toMatchObject({ last_name: 'Bien', request_id: first.body.request_id })
  })

  it('is not whoever is added from another window, unless it is just the same', async () => {
    render(dialog(newOne))
    await openQuickWindow()
    const rosita = await create('Rosita', 'Mal')
    await loseAnswer(rosita)
    closeQuickWindow()
    await openQuickWindow()
    const beto = await create('Beto', 'Sol')
    expect(beto.body.request_id).toEqual(expect.any(String))
    expect(beto.body.request_id).not.toBe(rosita.body.request_id)

    await loseAnswer(beto)
    closeQuickWindow()
    await openQuickWindow()
    expect((await create('Beto', 'Sol')).body.request_id).toBe(beto.body.request_id)
  })
})

it('a second patient added from the same treatment does not take the place of the first one', async () => {
  render(dialog(newOne))
  await openQuickWindow()
  const eva = await create('Eva', 'Prueba')
  await act(async () => eva.answer({ id: 'p9', first_name: 'Eva', last_name: 'Prueba' }))
  await openQuickWindow()

  expect((await create('Beto', 'Sol')).body.request_id).not.toBe(eva.body.request_id)
})
