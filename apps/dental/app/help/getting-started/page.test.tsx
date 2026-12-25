import { render, screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { RealTexts } from '@/tests/helpers/real-texts'
import GettingStartedPage from './page'

vi.unmock('next-intl')
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
const access = vi.hoisted(() => ({ allowed: ((): boolean => true) as (permission: string) => boolean }))
vi.mock('@/components/pricing/use-access', () => ({ useAccess: () => access }))

beforeEach(() => { access.allowed = () => true })

const show = (locale?: 'en') => render(<RealTexts locale={locale}><GettingStartedPage /></RealTexts>)
const titles = () => screen.getAllByRole('heading', { level: 3 }).map((title) => title.textContent)
// Without the one that goes back to the help
const links = () => screen.getAllByRole('link').slice(1).map((link) => [link.textContent, link.getAttribute('href')])

it('tells the same steps as the initial setup, with the way to each one', () => {
  show()

  expect(titles()).toEqual([
    'Crea tu espacio de trabajo', 'Agrega tu primera clínica',
    'Aparatos y mobiliario', 'Costos fijos', 'Tu horario', 'Insumos', 'Insumos de cada servicio',
    'Registra tu primer paciente',
  ])
  expect(links()).toEqual([
    ['Agregar mis aparatos', '/assets'], ['Agregar mis costos fijos', '/fixed-costs'], ['Poner mi horario', '/time'],
    ['Agregar mis insumos', '/supplies'], ['Elegir insumos', '/services'],
  ])
  expect(document.body.textContent).toContain('sin ellos tus costos y tus precios salen mal')
})

it('does not send anybody to a screen that they may not open', () => {
  access.allowed = (permission) => permission === 'services.view'
  show()

  expect(titles()).toHaveLength(8)
  expect(links()).toEqual([['Elegir insumos', '/services']])
})

it('says the same in English', () => {
  show('en')
  expect(titles()).toContain('Equipment and furniture')
  expect(links()).toContainEqual(['Set my schedule', '/time'])
})
