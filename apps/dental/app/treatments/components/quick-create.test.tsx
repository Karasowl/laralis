import type { ComponentProps } from 'react'
import { createPortal } from 'react-dom'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SelectOption } from '@/components/ui/select-with-create'
import type { Service, Treatment } from '@/hooks/use-treatments'
import { TreatmentDialog, type TreatmentDialogTarget } from './TreatmentDialog'

vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic: { id: 'c1' } }) }))

/** What the wizard of the services says when it ends. It has screens of its own, which are not under test here */
let wizard: { onValueChange: (value: string) => void; onCreatedOption: (option: SelectOption) => void }
let isWizardOpen: boolean
/** Whether the button of the picker is there while its quick window is open. Either way is fine for the form */
let keepsButton: boolean
vi.mock('@/components/ui/select-with-create', async (importOriginal) => {
  const { SelectWithCreate } = await importOriginal<typeof import('@/components/ui/select-with-create')>()
  return {
    SelectWithCreate: (props: ComponentProps<typeof SelectWithCreate>) => {
      if (props.createMode !== 'serviceWizard') return <SelectWithCreate {...props} />
      wizard = props as typeof wizard
      const hasButton = keepsButton || !isWizardOpen
      return (
        <>
          <p data-testid="service" role={hasButton ? 'combobox' : undefined} aria-expanded={false}>{props.value}</p>
          {isWizardOpen && createPortal(<div role="dialog" data-state="open"><button>save the service</button></div>, document.body)}
        </>
      )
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
  isWizardOpen = false
  keepsButton = false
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
  const add = (await screen.findByText('patients.addPatient')).closest('button')!
  // As the browser does: Enter also presses the button, unless the key was already taken
  if (fireEvent.keyDown(add, { key: 'Enter' })) fireEvent.click(add)
  await screen.findByRole('dialog', { name: 'patients.create_title' })
}
const quickWindow = () => screen.getByRole('dialog', { name: 'patients.create_title' })
const cancelQuickWindow = () => fireEvent.click(within(quickWindow()).getByRole('button', { name: 'cancel' }))
/** While it is saving. The button to cancel waits then */
const closeQuickWindow = () => fireEvent.keyDown(quickWindow(), { key: 'Escape' })
const choose = async (name: string) => {
  fireEvent.click(patientPicker())
  fireEvent.click(await screen.findByRole('option', { name }))
}
/** What the wizard says when the service is saved */
const finishWizard = () => act(async () => {
  wizard.onValueChange('s9')
  wizard.onCreatedOption({ value: 's9', label: 'Corona' })
})
/** What was sent when Create was pressed, and how to answer it */
const create = async (firstName: string, lastName: string) => {
  fireEvent.change(within(quickWindow()).getByLabelText(/fields\.first_name/), { target: { value: firstName } })
  fireEvent.change(within(quickWindow()).getByLabelText(/fields\.last_name/), { target: { value: lastName } })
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
    cancelQuickWindow()
    await openQuickWindow()
    const beto = await create('Beto', 'Sol')
    expect(beto.body.request_id).toEqual(expect.any(String))
    expect(beto.body.request_id).not.toBe(rosita.body.request_id)

    await loseAnswer(beto)
    cancelQuickWindow()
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

describe('what was added from the form of a treatment', () => {
  const onScreen = () => ({
    patient: patientPicker().textContent,
    service: screen.getByTestId('service').textContent,
    minutes: box('treatment-minutes'),
    price: box('treatment-sale_price'),
    balance: box('treatment-pending_balance'),
  })
  const asItWas = { patient: 'Luis Prueba', minutes: '45', price: '800', balance: '300' }

  it('is chosen when it arrives with the form still open', async () => {
    render(dialog(newOne))
    await openQuickWindow()
    const { answer } = await create('Eva', 'Prueba')
    await act(async () => answer({ id: 'p9', first_name: 'Eva', last_name: 'Prueba' }))
    expect(patientPicker().textContent).toBe('Eva Prueba')

    await finishWizard()
    expect([screen.getByTestId('service').textContent, box('treatment-minutes'), box('treatment-sale_price')]).toEqual(['s9', '90', '4500'])
  })

  it('does not give the treatment of somebody else to a patient that arrives late', async () => {
    const { rerender } = render(dialog(newOne))
    await openQuickWindow()
    const { answer } = await create('Eva', 'Prueba')
    closeQuickWindow()
    rerender(dialog(null))
    rerender(dialog(editOf(cleaning)))
    await waitFor(() => expect(onScreen()).toEqual({ ...asItWas, service: 's1' }))

    await act(async () => answer({ id: 'p9', first_name: 'Eva', last_name: 'Prueba' }))
    expect(onScreen()).toEqual({ ...asItWas, service: 's1' })
  })

  // The second one is a treatment that already has the service that was being added
  it.each([['another service', cleaning], ['that service', crown]])(
    'does not put the price of a service that arrives late in a treatment with %s',
    async (_name, service) => {
      const { rerender } = render(dialog(newOne))
      await screen.findByRole('dialog')
      const late = wizard
      rerender(dialog(null))
      rerender(dialog(editOf(service)))
      await waitFor(() => expect(onScreen()).toEqual({ ...asItWas, service: service.id }))

      await act(async () => {
        late.onValueChange('s9')
        late.onCreatedOption({ value: 's9', label: 'Corona' })
      })
      expect(onScreen()).toEqual({ ...asItWas, service: service.id })
    }
  )

  it('does not put that price either when what arrives late is the list with it', async () => {
    const { rerender } = render(dialog(newOne))
    await screen.findByRole('dialog')
    let arrive = () => {}
    loadRelatedData.mockReturnValueOnce(new Promise((resolve) => { arrive = () => resolve({ services: [crown] }) }))
    await finishWizard()
    rerender(dialog(null))
    rerender(dialog(editOf(crown)))
    await waitFor(() => expect(onScreen()).toEqual({ ...asItWas, service: 's9' }))

    await act(async () => arrive())
    expect(onScreen()).toEqual({ ...asItWas, service: 's9' })
  })

  // Whoever got tired of waiting closed the quick window, and the treatment was charged to somebody else
  it.each([
    ['in a new treatment, somebody chosen meanwhile', newOne, 'Luis Prueba'],
    ['in a saved one, who it was already for', editOf(cleaning), undefined],
  ])('leaves %s when a patient arrives with its quick window closed', async (_name, target, chosenMeanwhile) => {
    render(dialog(target))
    await openQuickWindow()
    const { answer } = await create('Eva', 'Prueba')
    closeQuickWindow()
    if (chosenMeanwhile) await choose(chosenMeanwhile)
    await act(async () => answer({ id: 'p9', first_name: 'Eva', last_name: 'Prueba' }))

    expect(patientPicker().textContent).toBe('Luis Prueba')
  })

  it.each([
    ['its quick window open again', openQuickWindow, () => choose('Eva Prueba')],
    [
      'the list of patients open',
      async () => { fireEvent.click(patientPicker()) },
      async () => { fireEvent.click(screen.getByRole('option', { name: 'Eva Prueba' })) },
    ],
  ])('leaves who was chosen when a patient arrives after closing its quick window, with %s', async (_name, goOn, chooseEva) => {
    // The open list hides the rest from a screen reader
    const chosen = () => within(document.getElementById('treatment-patient_id')!).getByRole('combobox', { hidden: true }).textContent
    render(dialog(editOf(cleaning)))
    await openQuickWindow()
    const { answer } = await create('Eva', 'Prueba')
    closeQuickWindow()
    await goOn()
    await act(async () => answer({ id: 'p9', first_name: 'Eva', last_name: 'Prueba' }))
    expect(chosen()).toBe('Luis Prueba')

    // She was left out that time only
    await chooseEva()
    expect(chosen()).toBe('Eva Prueba')
  })

  it('takes the place of who was chosen before when its quick window is still open', async () => {
    render(dialog(newOne))
    await screen.findByRole('dialog')
    await choose('Luis Prueba')
    await openQuickWindow()
    const { answer } = await create('Eva', 'Prueba')
    await act(async () => answer({ id: 'p9', first_name: 'Eva', last_name: 'Prueba' }))

    expect(patientPicker().textContent).toBe('Eva Prueba')
  })

  const withCleaning: TreatmentDialogTarget = { kind: 'create', values: { service_id: 's1', minutes: 30, sale_price: 600 } }
  it.each([
    ['closed', { isOpen: false, staysThere: true }, ['s1', '30', '600']],
    ['still open', { isOpen: true, staysThere: false }, ['s9', '90', '4500']],
    ['still open in front of the button', { isOpen: true, staysThere: true }, ['s9', '90', '4500']],
  ])('chooses a service over the one there was only with its wizard open: %s', async (_name, { isOpen, staysThere }, expected) => {
    isWizardOpen = isOpen
    keepsButton = staysThere
    render(dialog(withCleaning))
    await screen.findAllByRole('dialog')
    if (isOpen) fireEvent.click(screen.getByText('save the service'))
    await finishWizard()

    expect([screen.getByTestId('service').textContent, box('treatment-minutes'), box('treatment-sale_price')]).toEqual(expected)
  })

  // It was charged at the price of the catalog, which is zero when the wizard has just created it
  it.each([
    ['price', 'treatment-sale_price', '3800', ['90', '3800']],
    ['duration', 'treatment-minutes', '45', ['45', '4500']],
  ])('leaves the %s that is written while the list with the new service arrives', async (_name, field, value, expected) => {
    render(dialog(newOne))
    await screen.findByRole('dialog')
    let arrive = () => {}
    loadRelatedData.mockReturnValueOnce(new Promise((resolve) => { arrive = () => resolve({ services: [crown] }) }))
    await finishWizard()
    write(field, value)
    await act(async () => arrive())

    expect([box('treatment-minutes'), box('treatment-sale_price')]).toEqual(expected)
  })
})
