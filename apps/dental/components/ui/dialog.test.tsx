import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './dialog'
import { FormModal } from './form-modal'

const kinds = {
  window: (title: string, open: boolean) => (
    <Dialog open={open}>
      <DialogContent>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>text</DialogDescription>
      </DialogContent>
    </Dialog>
  ),
  form: (title: string, open: boolean) => (
    <FormModal open={open} onOpenChange={() => {}} title={title} description="text" onSubmit={() => {}}>fields</FormModal>
  ),
}
type Kind = keyof typeof kinds

/** Nothing is painted here, so what covers what is read from the class that says how high a piece goes, and then from their order */
const numberIn = (piece: Element, name: string) => Number(new RegExp(`(?:^|\\s)${name}(\\d+)`).exec(piece.className)?.[1])
const covers = (upper: Element, lower: Element) => {
  const difference = numberIn(upper, 'z-\\[') - numberIn(lower, 'z-\\[')
  return difference > 0 || (difference === 0 && Boolean(lower.compareDocumentPosition(upper) & Node.DOCUMENT_POSITION_FOLLOWING))
}
const find = (title: string) => {
  // The one behind is hidden from a screen reader, and has no name for it
  const content = screen.getAllByRole('dialog', { hidden: true }).find((one) => one.textContent?.includes(title))!
  return { content, veil: content.previousElementSibling! }
}

describe('a window that opens over another one', () => {
  const screenWith = (upper: Kind, lower: Kind, isOpen: boolean) => (
    // The one that opens later is written first, because their order in the code must not matter
    <>{kinds[upper]('upper', isOpen)}{kinds[lower]('lower', true)}</>
  )

  it.each<[Kind, Kind]>([['window', 'form'], ['form', 'window'], ['form', 'form'], ['window', 'window']])(
    'covers it and darkens it: a %s over a %s', (upper, lower) => {
      const { rerender } = render(screenWith(upper, lower, false))
      rerender(screenWith(upper, lower, true))
      const [top, behind] = [find('upper'), find('lower')]
      expect(covers(top.veil, behind.content)).toBe(true)
      expect(covers(top.content, top.veil)).toBe(true)
    }
  )

  // At the same height the last one goes on top, and a veil that comes back alone would be the last one
  it.each<Kind>(['window', 'form'])('takes its veil with it when it closes: a %s', (kind) => {
    render(kinds[kind]('upper', true))
    const { content, veil } = find('upper')
    const leaving = 'data-\\[state=closed\\]:duration-'
    expect(numberIn(veil, leaving)).toBeGreaterThanOrEqual(numberIn(content, leaving) || numberIn(content, 'duration-'))
  })
})
