import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { MessageContent } from './MessageContent'

describe('MessageContent', () => {
  it('never loads an image from an answer: its address could carry data of the clinic outside', () => {
    const { container } = render(<MessageContent role="assistant" text={'Hola ![gráfica](https://example.com/x.png?d=secreto) <img src="https://example.com/y.png">'} />)
    expect(container.querySelector('img')).toBeNull()
    expect(container.textContent).toContain('gráfica')
  })
})
