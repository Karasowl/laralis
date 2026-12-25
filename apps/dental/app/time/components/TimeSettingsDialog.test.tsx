import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { TimeSettingsDialog } from './TimeSettingsDialog'

// The global mock has no t.has, which the messages of the fields need
vi.mock('next-intl', () => {
  const t = Object.assign((key: string) => key, { has: () => true })
  return { useTranslations: () => t }
})

const BEFORE = { work_days: 22, hours_per_day: 8, real_pct: 80, monthly_goal_cents: null, working_days_config: null }
const field = (label: RegExp) => screen.getByLabelText(label) as HTMLInputElement

// jsdom does not draw, so it has nothing to bring into view
Element.prototype.scrollIntoView = vi.fn()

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

  it('warns that the marked weekdays are not the written days, next to both, and does not move the number', () => {
    render(<TimeSettingsDialog open onOpenChange={vi.fn()} settings={BEFORE} clinicId="A" canDetectDays={false} onSave={vi.fn()} />)
    const day = (name: string) => fireEvent.click(screen.getByRole('button', { name: `days.${name}.full` }))
    expect(screen.queryByText(/days_differ/)).toBeNull()

    for (const name of ['monday', 'wednesday', 'friday']) day(name)
    expect(screen.getAllByText('days_differ')).toHaveLength(2)
    expect(field(/work_days_per_month/).value).toBe('22')

    fireEvent.change(field(/work_days_per_month/), { target: { value: '13' } })
    expect(screen.queryByText('days_differ')).toBeNull()
  })

  it('accepts 40% of a clinic that begins, with a notice, and not 5% nor 101%', async () => {
    const onSave = vi.fn(async () => true)
    render(<TimeSettingsDialog open onOpenChange={vi.fn()} settings={BEFORE} clinicId="A" canDetectDays={false} onSave={onSave} />)
    const productivity = field(/productivity_percentage/)
    const save = () => fireEvent.click(screen.getByRole('button', { name: 'save' }))
    expect(screen.queryByText('unusual_productivity')).toBeNull()

    fireEvent.change(productivity, { target: { value: '5' } })
    save()
    await screen.findByText('time.validation.min_pct')
    fireEvent.change(productivity, { target: { value: '101' } })
    await screen.findByText('time.validation.max_pct')
    expect(onSave).not.toHaveBeenCalled()

    fireEvent.change(productivity, { target: { value: '40' } })
    screen.getByText('unusual_productivity')
    save()
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ real_pct: 40 }, expect.anything()))
  })
})
