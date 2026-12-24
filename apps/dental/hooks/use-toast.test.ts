import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast as sonner } from 'sonner'
import { useToast } from './use-toast'

vi.mock('sonner', () => ({
  toast: { success: vi.fn(() => 'ok'), error: vi.fn(() => 'bad'), warning: vi.fn(() => 'wait'), dismiss: vi.fn() },
}))

describe('useToast', () => {
  let toast: ReturnType<typeof useToast>['toast']

  beforeEach(() => {
    vi.clearAllMocks()
    toast = renderHook(() => useToast()).result.current.toast
    window.history.pushState({}, '', '/settings/booking')
  })

  it('shows on screen what the page wanted to say', () => {
    toast({ title: 'Reservas guardadas' })
    toast({ title: 'No se pudo guardar', description: 'Intenta de nuevo', variant: 'destructive' })

    expect(sonner.success).toHaveBeenCalledWith('Reservas guardadas', expect.anything())
    expect(sonner.error).toHaveBeenCalledWith(
      'No se pudo guardar',
      expect.objectContaining({ description: 'Intenta de nuevo' })
    )
  })

  it('gives the same message the same id, so it is on screen once', () => {
    toast({ title: 'Error', description: 'Sin conexión', variant: 'destructive' })
    toast({ title: 'Error', description: 'Sin conexión', variant: 'destructive' })
    toast({ title: 'Error', description: 'Otro', variant: 'destructive' })

    const ids = vi.mocked(sonner.error).mock.calls.map(([, options]) => options?.id)
    expect(ids[0]).toBe(ids[1])
    expect(ids[2]).not.toBe(ids[0])
  })

  it('says nothing on the sign-in page about data that nobody can load yet', () => {
    window.history.pushState({}, '', '/auth/login')

    toast({ title: 'Error', description: 'Unauthorized', variant: 'destructive' })

    expect(sonner.error).not.toHaveBeenCalled()
  })

  it('does not report what loads on its own and this person cannot see', () => {
    toast({ title: 'Error', description: 'Clinic access denied', variant: 'destructive' })
    toast({ title: 'Error', description: 'Forbidden: Missing permission expenses.view', variant: 'destructive' })
    expect(sonner.error).not.toHaveBeenCalled()

    toast({ title: 'No se pudo guardar la receta', description: 'Forbidden', variant: 'destructive' })
    expect(sonner.error).toHaveBeenCalledTimes(1)
  })

  it('does not show to the person what the server says to a programmer', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})

    toast({ title: 'Error', description: 'Internal server error (+4 más)', variant: 'destructive' })
    expect(sonner.error).toHaveBeenLastCalledWith('Error', expect.objectContaining({ description: 'couldNotLoad' }))

    toast({ title: 'No se pudieron cargar los respaldos', description: 'Failed to fetch', variant: 'destructive' })
    expect(sonner.error).toHaveBeenLastCalledWith('No se pudieron cargar los respaldos', expect.objectContaining({ description: undefined }))
  })
})
