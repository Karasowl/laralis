import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ListSearch } from './ListSearch'

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

const onSearch = vi.fn()
const box = () => screen.getByRole('textbox') as HTMLInputElement
const listWith = (search: string) => (
  <ListSearch search={search} onSearch={onSearch} placeholder="search" total={2} noun="patients" />
)
/** Writes, and waits until the box asks for it */
const search = (text: string) => {
  fireEvent.change(box(), { target: { value: text } })
  act(() => { vi.advanceTimersByTime(400) })
  expect(onSearch).toHaveBeenLastCalledWith(text)
}

it('does not lose what is written while the search before is on its way', () => {
  const { rerender } = render(listWith(''))
  search('seb')
  search('sebas ')
  fireEvent.change(box(), { target: { value: 'sebas r' } })

  // The address says them one by one, later than they were written
  rerender(listWith('seb'))
  expect(box().value).toBe('sebas r')
  rerender(listWith('sebas'))
  expect(box().value).toBe('sebas r')
})

it('shows the search that comes from going back or from clearing the filters', () => {
  const { rerender } = render(listWith('ana'))
  search('luis')
  rerender(listWith('luis'))

  rerender(listWith('ana'))
  expect(box().value).toBe('ana')
  rerender(listWith(''))
  expect(box().value).toBe('')
})

it('tells a screen reader the whole sentence when the box shows less to fit in a phone', () => {
  render(<ListSearch search="" onSearch={onSearch} placeholder="Name or phone" label="Search by name or phone" />)

  expect(box().placeholder).toBe('Name or phone')
  expect(screen.getByRole('textbox', { name: 'Search by name or phone' })).toBe(box())
})
