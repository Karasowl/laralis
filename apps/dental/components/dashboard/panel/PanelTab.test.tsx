import { useEffect } from 'react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { Tabs } from '@/components/ui/tabs'
import { PanelTab } from './PanelTab'

const onOpen = vi.fn()

function Content({ id }: { id: string }) {
  useEffect(() => { onOpen(id) }, [id])
  return <p>{id}</p>
}

const panel = (active: string, dataKey: string | null) => (
  <Tabs value={active}>
    {['overview', 'marketing'].map((value) => (
      <PanelTab key={value} value={value} active={active === value} dataKey={dataKey} skeleton={<p>loading</p>}>
        <Content id={value} />
      </PanelTab>
    ))}
  </Tabs>
)

describe('PanelTab', () => {
  it('waits for the clinic instead of showing an empty state', () => {
    render(panel('overview', null))
    expect(screen.getByText('loading')).toBeTruthy()
    expect(screen.queryByText('overview')).toBeNull()
  })

  it('only opens the tab in use and keeps the ones already opened', () => {
    onOpen.mockClear()
    const { rerender } = render(panel('overview', 'may'))
    expect(onOpen.mock.calls).toEqual([['overview']])

    rerender(panel('marketing', 'may'))
    rerender(panel('overview', 'may'))
    expect(onOpen.mock.calls).toEqual([['overview'], ['marketing']])
  })

  it('drops the hidden tabs when the period changes', () => {
    const { rerender } = render(panel('overview', 'may'))
    rerender(panel('marketing', 'may'))
    rerender(panel('marketing', 'june'))
    expect(screen.queryByText('overview')).toBeNull()
    expect(screen.getByText('marketing')).toBeTruthy()
  })
})
