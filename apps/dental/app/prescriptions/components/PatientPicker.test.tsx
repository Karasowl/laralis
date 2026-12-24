import { useState } from 'react'
import { flushSync } from 'react-dom'
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PatientPicker, type PatientList } from './PatientPicker'

const asked = vi.fn()
const onChange = vi.fn()

/** Somebody is registered from another computer before each time that the list is asked for */
function Picker(state: Partial<PatientList>) {
  const [names, setNames] = useState(['Ana'])
  const patients = {
    options: names.map((name) => ({ value: name, label: name })),
    loading: false,
    failed: false,
    reload: () => {
      asked()
      setNames([...names, `Registered ${names.length}`])
    },
    ...state,
  }
  return <PatientPicker id="patient" label="patient" patients={patients} value="" onChange={onChange} />
}

beforeEach(() => {
  vi.clearAllMocks()
  // The list of options needs both, and jsdom has none
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  Element.prototype.scrollIntoView = vi.fn()
})
afterEach(() => vi.unstubAllGlobals())

const open = () => fireEvent.click(screen.getByRole('combobox'))
const offered = () => screen.queryAllByRole('option').map((option) => option.textContent)

describe('the patients to choose from', () => {
  it('have whoever was registered since the list came, asking once each time it opens', () => {
    render(<Picker />)
    open()
    expect(offered()).toEqual(['Ana', 'Registered 1'])

    fireEvent.click(screen.getByRole('option', { name: 'Registered 1' }))
    expect(onChange).toHaveBeenCalledWith('Registered 1')
    expect(asked).toHaveBeenCalledTimes(1)

    open()
    expect(asked).toHaveBeenCalledTimes(2)
  })

  it('are not asked for again while they are on their way', () => {
    render(<Picker loading />)
    open()
    expect(offered()).toEqual(['Ana'])
    expect(asked).not.toHaveBeenCalled()
  })

  it('are asked for once by the button that tries again', () => {
    render(<Picker failed />)
    fireEvent.click(screen.getByRole('button', { name: 'treatments.retry' }))
    expect(asked).toHaveBeenCalledTimes(1)
  })

  // With nobody to offer the button is switched off while they come, and the touch that asked would be lost
  it('open at the first touch after a list that could not be read', () => {
    function EmptyPicker() {
      const [loading, setLoading] = useState(false)
      // A browser paints before the next one that listens to the same touch
      const reload = () => flushSync(() => setLoading(true))
      return <Picker options={[]} loading={loading} failed reload={reload} />
    }
    render(<EmptyPicker />)
    open()
    expect(screen.getByRole('listbox')).toBeTruthy()
  })
})
