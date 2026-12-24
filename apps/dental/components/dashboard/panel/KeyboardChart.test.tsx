import { createEvent, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { KeyboardChart } from './KeyboardChart'

vi.mock('recharts', () => ({ ResponsiveContainer: ({ children }: { children: React.ReactElement }) => children }))

const chart = (onMouseLeave = vi.fn()) => {
  render(
    <KeyboardChart>
      <div className="recharts-wrapper" onMouseLeave={onMouseLeave}>
        <svg tabIndex={0} data-testid="drawing" />
      </div>
    </KeyboardChart>
  )
  return { drawing: screen.getByTestId('drawing'), onMouseLeave }
}

describe('KeyboardChart', () => {
  it('does not take the focus with a tap, which would move the bubble to the first point', () => {
    const { drawing } = chart()
    const press = createEvent.mouseDown(drawing)
    fireEvent(drawing, press)

    expect(press.defaultPrevented).toBe(true)
  })

  it('hides the bubble when the keyboard moves on', () => {
    const { drawing, onMouseLeave } = chart()
    drawing.focus()
    expect(onMouseLeave).not.toHaveBeenCalled()

    fireEvent.blur(drawing)
    expect(onMouseLeave).toHaveBeenCalledOnce()
  })
})
