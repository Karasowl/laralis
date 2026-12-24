import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'

let currentClinic: { id: string } | null = null
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic }) }))

import { useClinicId, withClinic } from './use-clinic-id'

afterEach(() => {
  currentClinic = null
  document.cookie = 'clinicId=; path=/; max-age=0'
})

describe('useClinicId', () => {
  it('is the clinic on screen, even when another tab moved the cookie', () => {
    currentClinic = { id: 'north' }
    document.cookie = 'clinicId=south; path=/'
    expect(renderHook(() => useClinicId()).result.current).toBe('north')
  })

  it('is the one the browser remembers until the workspace loads', () => {
    document.cookie = 'other=1; path=/'
    document.cookie = 'clinicId=south; path=/'
    expect(renderHook(() => useClinicId()).result.current).toBe('south')
  })

  it('is nothing the first time ever, and then the server picks', () => {
    expect(renderHook(() => useClinicId()).result.current).toBeUndefined()
    expect(withClinic('/api/patients', undefined)).toBe('/api/patients')
  })
})

describe('withClinic', () => {
  it('keeps what the address already asks for', () => {
    expect(withClinic('/api/patients', 'north')).toBe('/api/patients?clinicId=north')
    expect(withClinic('/api/patients?search=ana', 'north')).toBe('/api/patients?search=ana&clinicId=north')
  })
})
