import { act, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FormModal } from './form-modal'

describe('FormModal', () => {
  it('saves only the window on top when it was opened from another form', async () => {
    const saveService = vi.fn((event: React.FormEvent) => event.preventDefault())
    const saveCategory = vi.fn()
    render(
      <form onSubmit={saveService}>
        <FormModal open onOpenChange={() => {}} title="Crear categoría" onSubmit={saveCategory} submitLabel="Crear">
          <input aria-label="Nombre de la categoría" />
        </FormModal>
      </form>
    )

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Crear' }))
    })

    expect(saveCategory).toHaveBeenCalledTimes(1)
    expect(saveService).not.toHaveBeenCalled()
  })

  it('sends the form once when the button is pressed twice', async () => {
    let finish = () => {}
    const save = vi.fn(() => new Promise<void>((resolve) => { finish = resolve }))
    render(
      <FormModal open onOpenChange={() => {}} title="Crear paciente" onSubmit={save} submitLabel="Guardar">
        <input aria-label="Nombre" />
      </FormModal>
    )
    const form = screen.getByLabelText('Nombre').closest('form')!

    await act(async () => {
      fireEvent.submit(form)
    })
    await act(async () => {
      fireEvent.submit(form)
    })
    await act(async () => finish())

    expect(save).toHaveBeenCalledTimes(1)
  })

  it('does not save a wrong year with "save and add another"', async () => {
    const saveAndAddAnother = vi.fn()
    const show = (date: string) => (
      <FormModal
        open
        onOpenChange={() => {}}
        title="Crear tratamiento"
        onSubmit={() => {}}
        secondaryAction={{ label: 'Guardar y agregar otro', onClick: saveAndAddAnother }}
      >
        <input aria-label="Fecha" type="date" min="1900-01-01" max="2100-12-31" value={date} onChange={() => {}} />
        {/* A price that only moves from 10 in 10 with the arrows. It was always possible to save another one here */}
        <input aria-label="Precio" type="number" step={10} value={1253} onChange={() => {}} />
      </FormModal>
    )
    const press = () => act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Guardar y agregar otro' }))
    })

    // Typed as 24/12/26
    const { rerender } = render(show('0026-12-24'))
    await press()
    expect(saveAndAddAnother).not.toHaveBeenCalled()

    rerender(show('2026-12-24'))
    await press()
    expect(saveAndAddAnother).toHaveBeenCalledTimes(1)
  })

  describe('when a field is not accepted', () => {
    const scrolledTo: Element[] = []

    beforeEach(() => {
      scrolledTo.length = 0
      Element.prototype.scrollIntoView = function () { scrolledTo.push(this) }
    })

    it('takes the person to the first one', async () => {
      function Supply() {
        const [failed, setFailed] = useState(false)
        return (
          <FormModal open onOpenChange={() => {}} title="Crear insumo" onSubmit={() => setFailed(true)} submitLabel="Guardar">
            <input aria-label="Nombre" />
            <input aria-label="Presentación" aria-invalid={failed || undefined} />
            <input aria-label="Precio" aria-invalid={failed || undefined} />
          </FormModal>
        )
      }
      render(<Supply />)

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
      })

      expect(document.activeElement).toBe(screen.getByLabelText('Presentación'))
      expect(scrolledTo).toEqual([screen.getByLabelText('Presentación')])
    })

    it('finds the field also when the form writes the message by hand', async () => {
      function Treatment() {
        const [failed, setFailed] = useState(false)
        return (
          <FormModal open onOpenChange={() => {}} title="Crear tratamiento" onSubmit={() => setFailed(true)} submitLabel="Guardar">
            <div>
              <button type="button" role="combobox" aria-expanded="false" aria-controls="patients">Seleccionar paciente</button>
              {failed && <p className="text-sm text-destructive">Este campo es requerido</p>}
            </div>
          </FormModal>
        )
      }
      render(<Treatment />)

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
      })

      expect(document.activeElement).toBe(screen.getByRole('combobox'))
      expect(scrolledTo).toEqual([screen.getByText('Este campo es requerido')])
    })
  })

  function Patient({ onClose }: { onClose: () => void }) {
    const [open, setOpen] = useState(true)
    const [source, setSource] = useState('Elegir')
    return (
      <FormModal
        open={open}
        onOpenChange={(next) => {
          setOpen(next)
          if (!next) onClose()
        }}
        title="Crear paciente"
      >
        <input aria-label="Nombre" />
        <button type="button" role="combobox" aria-expanded="false" aria-controls="list" onClick={() => setSource('Campaña')}>
          {source}
        </button>
      </FormModal>
    )
  }

  it('asks before throwing away what was typed', () => {
    const onClose = vi.fn()
    render(<Patient onClose={onClose} />)

    const name = screen.getByLabelText('Nombre')
    fireEvent.pointerDown(name)
    fireEvent.input(name, { target: { value: 'Lucía' } })
    fireEvent.click(screen.getByRole('button', { name: 'close' }))

    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByText('discardChanges.title')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'discardChanges.confirm' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('asks also when an option was chosen without typing', () => {
    const onClose = vi.fn()
    render(<Patient onClose={onClose} />)

    fireEvent.pointerDown(screen.getByRole('combobox'))
    fireEvent.click(screen.getByRole('combobox'))
    fireEvent.click(screen.getByRole('button', { name: 'close' }))

    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByText('discardChanges.title')).toBeTruthy()
  })

  it('does not ask when everything is back as it was', () => {
    const onClose = vi.fn()
    render(<Patient onClose={onClose} />)

    const name = screen.getByLabelText('Nombre')
    fireEvent.pointerDown(name)
    fireEvent.input(name, { target: { value: 'L' } })
    fireEvent.input(name, { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'close' }))

    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('closes right away when nothing was typed', () => {
    const onClose = vi.fn()
    render(<Patient onClose={onClose} />)

    fireEvent.click(screen.getByRole('button', { name: 'close' }))

    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
