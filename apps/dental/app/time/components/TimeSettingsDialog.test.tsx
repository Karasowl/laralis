import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { TimeSettingsDialog } from './TimeSettingsDialog'

const BEFORE = { work_days: 22, hours_per_day: 8, real_pct: 80, monthly_goal_cents: null, working_days_config: null }
const field = (label: RegExp) => screen.getByLabelText(label) as HTMLInputElement

describe('TimeSettingsDialog', () => {
  it('keeps what is being typed and sends only that, when the settings change from another device', async () => {
    const onSave = vi.fn(async () => true)
    const dialog = (settings: typeof BEFORE) => (
      <TimeSettingsDialog open onOpenChange={vi.fn()} settings={settings} clinicId="A" canDetectDays={false} onSave={onSave} />
    )
    const { rerender } = render(dialog(BEFORE))
    fireEvent.change(field(/hours_per_day/), { target: { value: '7.5' } })

    // The screen read everything again behind the window
    rerender(dialog({ ...BEFORE, work_days: 20, real_pct: 75 }))
    expect(field(/hours_per_day/).value).toBe('7.5')
    expect(field(/work_days_per_month/).value).toBe('22')

    fireEvent.click(screen.getByRole('button', { name: 'save' }))
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(onSave).toHaveBeenCalledWith({ hours_per_day: 7.5 }, expect.anything())
  })
})
