import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { describe, expect, it, vi } from 'vitest'
import { NumberWheelGuard } from '@/components/providers/number-wheel-guard'
import { InputField, TextareaField } from './form-field'

const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } })

describe('InputField with text', () => {
  it('gives the typed text to the forms that read the value with String()', () => {
    const save = vi.fn()
    render(<InputField label="Nombre" value="" onChange={(value: unknown) => save(String(value))} />)

    type(screen.getByLabelText('Nombre'), 'Clínica Ñandú')

    expect(save).toHaveBeenCalledWith('Clínica Ñandú')
  })

  it('still gives the event to the forms that read the event', () => {
    const save = vi.fn()
    render(
      <InputField
        label="Nombre"
        value=""
        onChange={(event: React.ChangeEvent<HTMLInputElement>) => save(event.target.value)}
      />
    )

    type(screen.getByLabelText('Nombre'), 'Sala 2')

    expect(save).toHaveBeenCalledWith('Sala 2')
  })

  it('reads long texts the same way', () => {
    const save = vi.fn()
    render(<TextareaField label="Notas" value="" onChange={(value: unknown) => save(String(value))} />)

    type(screen.getByLabelText('Notas'), 'Alergia al látex')

    expect(save).toHaveBeenCalledWith('Alergia al látex')
  })
})

describe('InputField with numbers', () => {
  // Most forms turn the text into a number on every key
  function Portions({ onValue }: { onValue?: (value: number) => void }) {
    const [portions, setPortions] = useState(8)
    return (
      <>
        <InputField
          label="Porciones"
          type="number"
          value={portions}
          onChange={(value: unknown) => {
            const next = Number(value) || 0
            setPortions(next)
            onValue?.(next)
          }}
        />
        <button type="button" onClick={() => setPortions(30)}>Usar 30</button>
      </>
    )
  }

  it('can be emptied and written again', () => {
    const onValue = vi.fn()
    render(<Portions onValue={onValue} />)
    const field = screen.getByLabelText<HTMLInputElement>('Porciones')

    fireEvent.focus(field)
    type(field, '')
    expect(field.value).toBe('')

    type(field, '24')
    expect(field.value).toBe('24')
    expect(onValue).toHaveBeenLastCalledWith(24)
  })

  it('shows what will be saved when the person leaves the field', () => {
    render(<Portions />)
    const field = screen.getByLabelText<HTMLInputElement>('Porciones')

    fireEvent.focus(field)
    type(field, '')
    fireEvent.blur(field)

    expect(field.value).toBe('0')
  })

  it('follows a change made by the form while the field is active', () => {
    render(<Portions />)
    const field = screen.getByLabelText<HTMLInputElement>('Porciones')

    fireEvent.focus(field)
    type(field, '24')
    fireEvent.click(screen.getByText('Usar 30'))

    expect(field.value).toBe('30')
  })

  it('works registered in react-hook-form', async () => {
    const save = vi.fn()
    function Minutes() {
      const form = useForm({ defaultValues: { minutes: 45 } })
      return (
        <form onSubmit={form.handleSubmit((values) => save(values))}>
          <InputField label="Minutos" type="number" {...form.register('minutes', { valueAsNumber: true })} />
          <button type="submit">Guardar</button>
        </form>
      )
    }
    render(<Minutes />)

    type(screen.getByLabelText('Minutos'), '75')
    await act(async () => {
      fireEvent.click(screen.getByText('Guardar'))
    })

    expect(save).toHaveBeenCalledWith({ minutes: 75 })
  })

  it('keeps a number half written when the person goes to another app and comes back', () => {
    const select = vi.spyOn(HTMLInputElement.prototype, 'select')
    render(<Portions />)
    const field = screen.getByLabelText<HTMLInputElement>('Porciones')
    act(() => field.focus())
    type(field, '7')
    expect(select).toHaveBeenCalledTimes(1)

    // The browser tells the field, which is still the one with the keyboard
    fireEvent.blur(field)
    fireEvent.focus(field)
    expect(select).toHaveBeenCalledTimes(1)

    // Coming from another field, the first key goes over the number
    act(() => field.blur())
    act(() => field.focus())
    expect(select).toHaveBeenCalledTimes(2)
    select.mockRestore()
  })

  it('does not let the mouse wheel change the number', async () => {
    render(<><NumberWheelGuard /><Portions /></>)
    const field = screen.getByLabelText<HTMLInputElement>('Porciones')
    field.focus()

    fireEvent.wheel(field, { deltaY: 100 })
    // The browser only changes a number that can be written
    expect(field.readOnly).toBe(true)

    await waitFor(() => expect(field.readOnly).toBe(false))
    expect(document.activeElement).toBe(field)
  })
})

describe('InputField with dates', () => {
  it('does not accept the year 90 when the person typed it with two digits', () => {
    render(<InputField label="Fecha de compra" type="date" value="0090-03-15" onChange={() => {}} />)

    expect(screen.getByLabelText<HTMLInputElement>('Fecha de compra').validity.valid).toBe(false)
  })

  it('accepts the dates of a clinic and the limits of each form', () => {
    render(
      <>
        <InputField label="Nacimiento" type="date" value="1931-05-02" onChange={() => {}} />
        <InputField label="Cita" type="date" value="2026-12-01" min="2026-12-24" onChange={() => {}} />
      </>
    )

    expect(screen.getByLabelText<HTMLInputElement>('Nacimiento').validity.valid).toBe(true)
    expect(screen.getByLabelText<HTMLInputElement>('Cita').validity.valid).toBe(false)
  })
})
