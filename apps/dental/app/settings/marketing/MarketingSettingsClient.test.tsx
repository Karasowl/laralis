import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl'
import { ANA, CENTRO, app, call, type Row } from '@/tests/helpers/in-memory-app'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DELETE as deleteCampaign, PATCH as changeCampaign } from '@/app/api/marketing/campaigns/[id]/route'
import { GET as campaigns, POST as createCampaign } from '@/app/api/marketing/campaigns/route'
import { GET as platforms } from '@/app/api/marketing/platforms/route'
import messages from '@/messages/es.json'
import MarketingSettingsClient from './MarketingSettingsClient'

vi.unmock('next-intl')
const permissions = vi.hoisted(() => ({ denied: [] as string[] }))
vi.mock('@/hooks/use-permissions', () => ({
  usePermissions: () => ({ can: (permission: string) => !permissions.denied.includes(permission) }),
}))
vi.mock('@/hooks/use-current-clinic', () => ({ useCurrentClinic: () => ({ currentClinic: { id: CENTRO } }) }))

type Route = Parameters<typeof call>[0]
const ROUTES: Record<string, Route> = {
  'GET /api/marketing/platforms': platforms,
  'GET /api/marketing/campaigns': campaigns,
  'POST /api/marketing/campaigns': createCampaign,
  'PATCH /api/marketing/campaigns/id': changeCampaign as Route,
  'DELETE /api/marketing/campaigns/id': deleteCampaign as Route,
}

const SOCIAL = 'd0000000-0000-4000-8000-000000000001'
const SEARCH = 'd0000000-0000-4000-8000-000000000002'
const SMILES = 'e0000000-0000-4000-8000-000000000001'
const PLATFORMS: Row[] = [
  { id: SOCIAL, entity_type: 'marketing_platform', name: 'social', display_name: 'Red social', is_system: true, is_active: true },
  { id: SEARCH, entity_type: 'marketing_platform', name: 'search', display_name: 'Buscador', is_system: true, is_active: true },
]

async function clinicWith(tables: Record<string, Row[]> = {}) {
  app.reset({
    categories: PLATFORMS,
    marketing_campaigns: [
      { id: SMILES, clinic_id: CENTRO, name: 'Sonrisas', platform_id: SOCIAL, is_active: true },
      // Written before the campaigns could be archived
      { id: 'e0000000-0000-4000-8000-000000000002', clinic_id: CENTRO, name: 'Primavera', platform_id: SEARCH, is_active: true },
    ],
    patients: [{ id: 'p1', clinic_id: CENTRO, campaign_id: SMILES }],
    ...tables,
  })
  await app.signIn(ANA, CENTRO)
}

const openPage = () => render(
  <NextIntlClientProvider locale="es" messages={messages as unknown as AbstractIntlMessages}>
    <MarketingSettingsClient />
  </NextIntlClientProvider>
)
const headings = () => screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)
const rowOf = (name: string) => screen.getByText(name).closest('tr') as HTMLElement
const choose = async (campaign: string, action: string) => {
  fireEvent.keyDown(within(rowOf(campaign)).getByRole('button', { name: `Opciones de ${campaign}` }), { key: 'Enter' })
  fireEvent.click(await screen.findByRole('menuitem', { name: action }))
}

let isPhone = false
beforeEach(() => {
  permissions.denied = []
  isPhone = false
  Element.prototype.scrollIntoView = () => undefined
  vi.stubGlobal('matchMedia', () => ({ matches: isPhone, addEventListener() {}, removeEventListener() {} }))
  vi.stubGlobal('fetch', vi.fn(async (address: string, { method = 'GET', body }: RequestInit = {}) => {
    const [path] = address.split('?')
    const id = path.match(/campaigns\/(.+)$/)?.[1]
    const route = ROUTES[`${method} ${id ? path.replace(id, 'id') : path}`]
    const { status, body: answer } = await call(route, address, { method, id, body: body ? JSON.parse(String(body)) : undefined })
    return new Response(JSON.stringify(answer), { status })
  }))
})

describe('MarketingSettingsClient', () => {
  it('opens on the campaigns of the clinic, with the platforms after them', async () => {
    await clinicWith()
    openPage()

    expect(await screen.findByText('Sonrisas')).toBeTruthy()
    expect(headings()).toEqual(['Campañas', 'Plataformas'])
    expect(screen.getByText('2 activas')).toBeTruthy()
    expect(rowOf('Sonrisas').textContent).toContain('Red social')
    expect(rowOf('Primavera').textContent).toContain('Buscador')
  })

  it('says on a phone the platform and the patients of each campaign, in the same place', async () => {
    isPhone = true
    await clinicWith()
    openPage()

    const name = await screen.findByText('Sonrisas')
    expect(document.querySelectorAll('tbody tr')).toHaveLength(0)
    expect(name.parentElement?.parentElement?.textContent).toBe('SonrisasRed social1 paciente')
  })

  it('asks for the platform of a new campaign and stores nothing without it', async () => {
    await clinicWith({ marketing_campaigns: [] })
    openPage()

    expect(await screen.findByText('Agrega la primera y di en qué plataforma te anuncias.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Agregar campaña' }))
    fireEvent.change(await screen.findByPlaceholderText('Ej: Promoción de febrero'), { target: { value: 'Verano' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('Elige una plataforma.')).toBeTruthy()
    expect(app.rows('marketing_campaigns')).toEqual([])

    fireEvent.keyDown(screen.getByRole('combobox', { name: /En qué plataforma/ }), { key: 'Enter' })
    fireEvent.click(await screen.findByRole('option', { name: 'Buscador' }))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(app.rows('marketing_campaigns')).toMatchObject([{ name: 'Verano', platform_id: SEARCH }]))
    expect(await screen.findByText('Verano')).toBeTruthy()
  })

  it('puts a campaign away and brings it back as it was', async () => {
    await clinicWith()
    openPage()
    await screen.findByText('Sonrisas')

    await choose('Sonrisas', 'Archivar')
    expect(await screen.findByText('1 activa')).toBeTruthy()
    expect(app.row('marketing_campaigns', SMILES)?.is_archived).toBe(true)

    await choose('Sonrisas', 'Restaurar')
    expect(await screen.findByText('2 activas')).toBeTruthy()
    expect(app.row('marketing_campaigns', SMILES)).toMatchObject({ name: 'Sonrisas', platform_id: SOCIAL, is_archived: false })
  })

  it('offers no changes to who may only look', async () => {
    permissions.denied = ['campaigns.create', 'campaigns.edit', 'campaigns.delete']
    await clinicWith()
    openPage()

    expect(await screen.findByText('Sonrisas')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Agregar|Opciones de/ })).toBeNull()
  })
})
