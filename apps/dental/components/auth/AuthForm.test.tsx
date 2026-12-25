import { render, screen } from '@testing-library/react'
import { useForm } from 'react-hook-form'
import { describe, expect, it } from 'vitest'
import { AuthForm } from './AuthForm'

function SignIn({ isSubmitting }: { isSubmitting: boolean }) {
  const form = useForm()
  return (
    <AuthForm title="Entrar" form={form} onSubmit={() => {}} isSubmitting={isSubmitting} submitLabel="Continuar">
      <input aria-label="Correo" />
    </AuthForm>
  )
}

/** What the translator of the browser does: each text of the page goes inside a <font> of its own. */
function translatePage() {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  const texts: Text[] = []
  while (walker.nextNode()) texts.push(walker.currentNode as Text)
  for (const text of texts) {
    const font = document.createElement('font')
    font.textContent = `${text.data} (translated)`
    text.replaceWith(font)
  }
}

describe('AuthForm with the page translated by the browser', () => {
  it('goes on working when it starts and stops sending', () => {
    const { rerender } = render(<SignIn isSubmitting={false} />)
    translatePage()

    expect(() => rerender(<SignIn isSubmitting />)).not.toThrow()
    translatePage()
    expect(() => rerender(<SignIn isSubmitting={false} />)).not.toThrow()

    const button = screen.getByRole('button')
    expect(button.textContent).toBe('Continuar')
    expect(button.querySelector('svg')).toBeNull()
  })
})
