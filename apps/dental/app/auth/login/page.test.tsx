import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { hydrateRoot, type Root } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import LoginPage from './page'

const login = vi.hoisted(() => vi.fn())
vi.mock('@/hooks/use-auth', () => ({
  useAuth: () => ({ login, loading: false, error: null, clearError: () => {} }),
}))
vi.mock('@/components/auth/AuthLayout', () => ({
  AuthLayout: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}))

describe('sign in on a slow connection', () => {
  let root: Root | undefined

  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  })

  afterEach(() => {
    act(() => root?.unmount())
    vi.unstubAllGlobals()
    document.body.innerHTML = ''
  })

  function showServerPage() {
    const container = document.createElement('div')
    document.body.append(container)
    container.innerHTML = renderToString(<LoginPage />)
    return container
  }

  it('never writes the password in the address: nothing is sent until the page is awake', () => {
    const container = showServerPage()

    expect(container.querySelector('form')?.method).toBe('post')
    expect(container.querySelector<HTMLButtonElement>('button[type=submit]')?.disabled).toBe(true)
  })

  it('keeps and sends what was written before the page was awake', async () => {
    const container = showServerPage()
    container.querySelector<HTMLInputElement>('input[type=email]')!.value = 'ana@clinica.test'
    container.querySelector<HTMLInputElement>('input[type=password]')!.value = 'Secreta123'

    await act(async () => {
      root = hydrateRoot(container, <LoginPage />)
    })

    const button = screen.getByRole<HTMLButtonElement>('button', { name: 'submit' })
    expect(button.disabled).toBe(false)
    fireEvent.click(button)
    await waitFor(() =>
      expect(login).toHaveBeenCalledWith({ email: 'ana@clinica.test', password: 'Secreta123', remember: false }))
  })

  it('says if the person wants to be remembered, and only when they mark it', async () => {
    const container = showServerPage()
    container.querySelector<HTMLInputElement>('input[type=email]')!.value = 'ana@clinica.test'
    container.querySelector<HTMLInputElement>('input[type=password]')!.value = 'Secreta123'
    await act(async () => {
      root = hydrateRoot(container, <LoginPage />)
    })

    const box = screen.getByRole('checkbox', { name: 'rememberMe' })
    expect(box.getAttribute('aria-checked')).toBe('false')
    fireEvent.click(box)
    expect(box.getAttribute('aria-checked')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'submit' }))
    await waitFor(() => expect(login).toHaveBeenLastCalledWith(expect.objectContaining({ remember: true })))
  })

  it('takes the message away while the field is corrected, so the button does not move under the finger', async () => {
    const container = showServerPage()
    await act(async () => {
      root = hydrateRoot(container, <LoginPage />)
    })
    const email = container.querySelector<HTMLInputElement>('input[type=email]')!

    fireEvent.input(email, { target: { value: 'ana' } })
    fireEvent.blur(email)
    expect(await screen.findByRole('alert')).toBeTruthy()

    fireEvent.input(email, { target: { value: 'ana@clinica.test' } })
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
  })
})
