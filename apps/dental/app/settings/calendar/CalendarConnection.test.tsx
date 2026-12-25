import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'

vi.mock('next-intl', () => {
  const t = (key: string) => key
  return { useTranslations: () => t }
})
vi.mock('@/hooks/use-permissions', () => ({ usePermissions: () => ({ can: () => true }) }))

import { CalendarConnection } from './CalendarConnection'

let connected: boolean

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async (_address: string, init?: RequestInit) => {
    if (init?.method === 'DELETE') connected = false
    return Response.json({ connected, config: connected ? { calendar_id: 'agenda', connected_email: 'eva@demo.test' } : null })
  }))
})

it('does not offer to connect an account, because the appointments are not copied', async () => {
  connected = false
  const { container } = render(<CalendarConnection />)
  await act(() => new Promise((resolve) => setTimeout(resolve, 10)))
  expect(fetch).toHaveBeenCalled()
  expect(container.innerHTML).toBe('')
})

it('lets who connected one before take it out', async () => {
  connected = true
  const { container } = render(<CalendarConnection />)
  expect(await screen.findByText('notCopied')).toBeTruthy()
  expect(screen.getByText('eva@demo.test')).toBeTruthy()

  fireEvent.click(screen.getByRole('button', { name: 'disconnect' }))
  await screen.findByText('disconnectWarning')
  fireEvent.click(screen.getAllByRole('button', { name: 'disconnect' }).at(-1)!)
  await waitFor(() => expect(container.innerHTML).toBe(''))
})
