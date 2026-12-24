import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { hasUnsavedWork } from '@/hooks/use-unsaved-work'
import { BookingSettingsClient } from './BookingSettingsClient'

vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }))
vi.mock('@/hooks/use-permissions', () => ({ usePermissions: () => ({ can: () => true }) }))
vi.mock('./BookingHoursCard', () => ({ BookingHoursCard: () => null }))
vi.mock('./BookingLinkCard', () => ({ BookingLinkCard: () => null }))
vi.mock('./BookingRulesCard', () => ({ BookingRulesCard: () => null }))
vi.mock('./BookingServicesCard', () => ({ BookingServicesCard: () => null }))

const SETTINGS = {
  clinic: { slug: 'clinica-prueba' },
  services: [],
  selected_service_ids: [],
  booking_config: {
    enabled: true,
    min_advance_hours: 2,
    max_advance_days: 30,
    slot_duration_minutes: 30,
    buffer_minutes: 0,
    working_hours: {},
    welcome_message: null,
    confirmation_message: null,
  },
}

afterEach(() => vi.unstubAllGlobals())

it('says that something is not saved until it is undone', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ data: SETTINGS })))
  render(<BookingSettingsClient />)
  const message = await screen.findByLabelText('welcome_message')
  expect(hasUnsavedWork()).toBe(false)

  fireEvent.change(message, { target: { value: 'Hola' } })
  expect(hasUnsavedWork()).toBe(true)

  fireEvent.change(message, { target: { value: '' } })
  expect(hasUnsavedWork()).toBe(false)
})
