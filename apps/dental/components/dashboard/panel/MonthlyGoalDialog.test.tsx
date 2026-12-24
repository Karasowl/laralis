import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MonthlyGoalDialog } from './MonthlyGoalDialog'

const saveSettings = vi.fn()
const reading = { loading: true }
vi.mock('@/hooks/use-time-settings', () => ({
  useTimeSettings: () => ({
    settings: { monthly_goal_cents: 12_000_000 },
    hasRecord: true,
    loading: reading.loading,
    error: null,
    saveSettings,
  }),
}))

/** Opens the dialog and lets it finish reading the time settings. */
const openDialog = () => {
  const seen = { closed: 0, saved: [] as Array<number | null> }
  const dialog = () => (
    <MonthlyGoalDialog
      clinicId="c1"
      breakEvenCents={7_500_000}
      onClose={() => { seen.closed += 1 }}
      onSaved={(goal) => { seen.saved.push(goal) }}
      openedBy={{ current: null }}
    />
  )
  reading.loading = true
  const { rerender } = render(dialog())
  reading.loading = false
  rerender(dialog())
  return { seen, field: screen.getByLabelText('goalAmount') as HTMLInputElement }
}

/** Sends the goal and returns the function that delivers the answer of the server. */
const save = (field: HTMLInputElement, typed: string) => {
  let answer: (saved: boolean) => void = () => undefined
  saveSettings.mockReturnValueOnce(new Promise<boolean>((resolve) => { answer = resolve }))
  fireEvent.change(field, { target: { value: typed } })
  fireEvent.submit(field.form as HTMLFormElement)
  return (saved: boolean) => act(async () => answer(saved))
}

describe('MonthlyGoalDialog', () => {
  beforeEach(() => { saveSettings.mockReset() })

  it('cannot be closed nor edited while it saves, because the correction would be lost', async () => {
    const { field, seen } = openDialog()
    const answer = save(field, '950000')

    fireEvent.keyDown(field, { key: 'Escape' })
    fireEvent.click(screen.getByText('cancel'))
    expect(seen.closed).toBe(0)
    expect(field.readOnly).toBe(true)

    await answer(true)
    expect(seen).toEqual({ closed: 1, saved: [95_000_000] })
  })

  it('gives the field back with what was typed when it could not be saved', async () => {
    const { field, seen } = openDialog()
    const answer = save(field, '95000')
    expect(field.readOnly).toBe(true)
    await answer(false)

    expect(field.readOnly).toBe(false)
    expect(field.value).toBe('95000')

    fireEvent.click(screen.getByText('cancel'))
    expect(seen).toEqual({ closed: 1, saved: [] })
  })
})
