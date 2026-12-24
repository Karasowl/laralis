import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SelectWithCreate, type SelectOption } from './select-with-create'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const LUIS = { value: 'p1', label: 'Luis Prueba' }
const EVA = { value: 'p2', label: 'Eva Prueba' }

/** Answers, in the order they were asked, what is being created */
let answers: ((option: SelectOption) => void)[]
const onCreatedOption = vi.fn()

function Field({ first = '', options = [LUIS] }: { first?: string; options?: SelectOption[] }) {
  const [value, setValue] = useState(first)
  return (
    <SelectWithCreate
      options={options}
      value={value}
      onValueChange={setValue}
      placeholder="patient"
      canCreate
      createLabel="add"
      createFields={[{ name: 'name', label: 'name', type: 'text' }]}
      onCreateSubmit={() => new Promise<SelectOption>((resolve) => { answers.push(resolve) })}
      onCreatedOption={onCreatedOption}
    />
  )
}

beforeEach(() => {
  answers = []
  onCreatedOption.mockClear()
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  Element.prototype.scrollIntoView = () => {}
})
afterEach(() => vi.unstubAllGlobals())

const button = () => screen.getByRole('combobox', { hidden: true })
const openWindow = async () => {
  fireEvent.click(button())
  fireEvent.click(await screen.findByRole('button', { name: 'add' }))
  await screen.findByRole('dialog')
}
const save = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'create' }))
  await act(async () => {})
}
const closeWindow = async () => {
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
}
const arrive = (option: SelectOption, which = 0) => act(async () => answers[which](option))

describe('what was created from the selector', () => {
  it('takes the place of the one that was chosen, while its window is open', async () => {
    render(<Field first="p1" />)
    await openWindow()
    await save()
    await arrive(EVA)

    expect(button().textContent).toBe('Eva Prueba')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(onCreatedOption).toHaveBeenCalledWith(EVA)
  })

  it.each([
    ['leaves the one that was chosen', 'p1', 'Luis Prueba'],
    ['fills the field that is still empty', '', 'Eva Prueba'],
  ])('%s when its window was closed before', async (_name, first, expected) => {
    render(<Field first={first} />)
    await openWindow()
    await save()
    await closeWindow()
    await arrive(EVA)

    expect(button().textContent).toBe(expected)
    fireEvent.click(button())
    expect(screen.getByRole('option', { name: 'Eva Prueba' })).toBeTruthy()
  })

  it('does not close the window of another one that is being written', async () => {
    render(<Field first="p1" />)
    await openWindow()
    await save()
    await closeWindow()
    await openWindow()
    await arrive(EVA)

    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(button().textContent).toBe('Luis Prueba')
  })

  it('says nothing to a form that is already gone', async () => {
    const { unmount } = render(<Field />)
    await openWindow()
    await save()
    unmount()
    await arrive(EVA)

    expect(onCreatedOption).not.toHaveBeenCalled()
  })
})

describe('a long list', () => {
  const patients = Array.from({ length: 120 }, (_, i) => ({ value: `p${i}`, label: `Paciente ${i}` }))
  const drawn = () => screen.getAllByRole('option').length

  it('is drawn in parts, as the person goes down', () => {
    render(<Field options={patients} />)
    fireEvent.click(button())
    expect(drawn()).toBe(50)

    const list = screen.getByRole('listbox')
    Object.defineProperties(list, { scrollHeight: { value: 2200, configurable: true }, clientHeight: { value: 400, configurable: true } })
    fireEvent.scroll(list, { target: { scrollTop: 100 } })
    expect(drawn()).toBe(50)
    fireEvent.scroll(list, { target: { scrollTop: 1500 } })
    expect(drawn()).toBe(100)
  })

  it('is searched whole, also what is not drawn yet', () => {
    render(<Field options={patients} />)
    fireEvent.click(button())
    fireEvent.change(screen.getByPlaceholderText('search'), { target: { value: 'paciente 119' } })
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['Paciente 119'])
  })
})
