import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeConvex } from '@/tests/helpers/fake-convex'

vi.mock('@/lib/convex/server', async () => (await import('@/tests/helpers/fake-convex')).fakeConvexServer)
vi.mock('@/lib/security/clinic-actor', () => ({ clinicActor: vi.fn() }))

import { repeatedCampaign, repeatedPlatform } from './store'

const CLINIC = 'clinic-a'

beforeEach(() => {
  fakeConvex.reset()
  fakeConvex.seed('categories', [
    { id: 'meta', entity_type: 'marketing_platform', display_name: 'Meta Ads', is_system: true },
    { id: 'mine', entity_type: 'marketing_platform', display_name: 'Volantes', clinic_id: CLINIC },
    { id: 'theirs', entity_type: 'marketing_platform', display_name: 'Radio', clinic_id: 'clinic-b' },
    { id: 'expense', entity_type: 'expense', display_name: 'Renta' },
  ])
  fakeConvex.seed('marketing_campaigns', [
    { id: 'summer', clinic_id: CLINIC, platform_id: 'meta', name: 'Promoción Verano' },
    { id: 'old', clinic_id: CLINIC, platform_id: 'meta', name: 'Navidad', is_archived: true },
    { id: 'other', clinic_id: 'clinic-b', platform_id: 'meta', name: 'Blanqueamiento' },
  ])
})

describe('names of platforms and campaigns', () => {
  it('does not take the same name twice in a platform', async () => {
    const taken = async (name: string, platform_id = 'meta', id?: string) =>
      Boolean(await repeatedCampaign(CLINIC, { id, name, platform_id }))
    expect(await taken(' promocion VERANO')).toBe(true)
    // Its own name, another platform, one put away and another clinic
    expect(await taken('Promoción verano', 'meta', 'summer')).toBe(false)
    expect(await taken('Promoción Verano', 'mine')).toBe(false)
    expect(await taken('Navidad')).toBe(false)
    expect(await taken('Blanqueamiento')).toBe(false)
  })

  it('counts the platforms of the system and not the ones of other clinics', async () => {
    const taken = async (name: string, id?: string) => Boolean(await repeatedPlatform(CLINIC, name, id))
    expect(await taken('meta ads')).toBe(true)
    expect(await taken('VOLANTES')).toBe(true)
    expect(await taken('Volantes', 'mine')).toBe(false)
    expect(await taken('Radio')).toBe(false)
    expect(await taken('Renta')).toBe(false)
  })
})
