import type { ReactNode } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl'
import type { SnapshotListItem } from '@/hooks/use-snapshots'
import messages from '@/messages/es.json'
import { SnapshotCard } from './SnapshotCard'

// The shared setup mocks next-intl. Here the real texts are under test.
vi.unmock('next-intl')

const inSpanish = ({ children }: { children: ReactNode }) => (
  <NextIntlClientProvider locale="es" messages={messages as unknown as AbstractIntlMessages} timeZone="America/Mexico_City">
    {children}
  </NextIntlClientProvider>
)
const backup: SnapshotListItem = {
  id: 'b1',
  createdAt: new Date(2026, 10, 14, 2, 0).toISOString(),
  type: 'scheduled',
  compressedSizeBytes: 200_000,
  recordCounts: { patients: 1, treatments: 340, expenses: 45, assets: 3 },
  schemaVersion: 69,
}
const show = (snapshot: SnapshotListItem, latest = false) =>
  render(
    <SnapshotCard snapshot={snapshot} latest={latest} canManage onDownload={vi.fn()} onDelete={vi.fn()} onRestore={vi.fn()} />,
    { wrapper: inSpanish }
  ).container.textContent

beforeEach(() => vi.useFakeTimers({ now: new Date(2026, 10, 15, 9, 0), toFake: ['Date'] }))
afterEach(() => vi.useRealTimers())

it('says first when the last copy was, and then what it has, without its version or its size', () => {
  const text = show(backup, true)
  expect(text).toMatch(/^Última copia: ayer, 2:00/)
  screen.getByText('1 paciente')
  screen.getByText('340 tratamientos')
  screen.getByText('45 gastos')
  expect(text).not.toMatch(/v69|KB|registro/)
})

it('says only the date of the ones before', () => {
  expect(show({ ...backup, createdAt: new Date(2026, 9, 3, 2, 0).toISOString() })).toMatch(/^3 oct 2026/)
})

it('leaves out what an old backup did not count, and names the rest inside', () => {
  const text = show({ ...backup, recordCounts: { patients: 0, assets: 3 } })
  expect(text).toContain('0 pacientes')
  expect(text).not.toMatch(/tratamiento|gasto/)
  fireEvent.click(screen.getByRole('button', { name: /^Ver detalles/ }))
  screen.getByText('Aparatos y mobiliario: 3')
})
