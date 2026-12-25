import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DataTable } from './DataTable'
import { SearchInput } from './search-input'

it.each([
  ['a table', <DataTable key="table" data={[{ id: '1', name: 'Ana' }]} columns={[{ key: 'name', label: 'Name' }]} searchKey="name" />],
  ['a list', <SearchInput key="list" />],
])('goes on in the search of %s after clearing it', (_name, search) => {
  render(search)
  const box = screen.getByRole('textbox')
  fireEvent.change(box, { target: { value: 'zzz' } })
  fireEvent.click(screen.getByRole('button', { name: 'clearSearch' }))

  expect((box as HTMLInputElement).value).toBe('')
  expect(document.activeElement).toBe(box)
})

describe('DataTable sticky actions', () => {
  it('keeps the desktop actions column pinned without mounting the hidden mobile copy', () => {
    const actions = {
      key: 'actions',
      label: 'Actions',
      sortable: false,
      sticky: 'right' as const,
      render: () => <button type="button">Edit treatment</button>,
    }

    render(
      <DataTable
        data={[{ id: 'treatment-1', patient: 'Test patient' }]}
        columns={[
          { key: 'patient', label: 'Patient' },
          actions,
        ]}
        mobileColumns={[
          { key: 'patient', label: 'Patient' },
          actions,
        ]}
      />
    )

    const actionsHeader = screen.getByRole('columnheader', { name: 'Actions' })
    expect(actionsHeader.classList.contains('sticky')).toBe(true)
    expect(actionsHeader.classList.contains('right-0')).toBe(true)
    expect(screen.getAllByRole('button', { name: 'Edit treatment' })).toHaveLength(1)
  })

  it('mounts only one bounded page and navigates through the full collection', () => {
    const data = Array.from({ length: 120 }, (_, index) => ({
      id: `treatment-${index + 1}`,
      patient: `Patient ${index + 1}`,
    }))

    render(
      <DataTable
        data={data}
        columns={[{ key: 'patient', label: 'Patient' }]}
        pageSize={25}
        showCount
      />
    )

    expect(screen.getByText('Patient 1')).not.toBeNull()
    expect(screen.getByText('Patient 25')).not.toBeNull()
    expect(screen.queryByText('Patient 26')).toBeNull()
    expect(screen.getByText('1 / 5')).not.toBeNull()
    expect(document.querySelectorAll('tbody tr')).toHaveLength(25)

    fireEvent.click(screen.getByRole('button', { name: 'nextPage' }))

    expect(screen.queryByText('Patient 1')).toBeNull()
    expect(screen.getByText('Patient 26')).not.toBeNull()
    expect(screen.getByText('2 / 5')).not.toBeNull()
    expect(document.querySelectorAll('tbody tr')).toHaveLength(25)
  })

  it('switches to the mobile cards without retaining the desktop rows', async () => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: vi.fn().mockImplementation(() => ({
        matches: true,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    })

    render(
      <DataTable
        data={[{ id: 'treatment-mobile', patient: 'Mobile patient' }]}
        columns={[{ key: 'patient', label: 'Patient' }]}
        mobileColumns={[{ key: 'patient', label: 'Patient' }]}
      />
    )

    await waitFor(() => expect(screen.getByText('Mobile patient')).not.toBeNull())
    expect(document.querySelectorAll('tbody tr')).toHaveLength(0)
    expect(screen.getAllByText('Mobile patient')).toHaveLength(1)
  })

  it('delegates page changes when the server owns pagination', () => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: vi.fn().mockImplementation(() => ({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    })
    const onPageChange = vi.fn()
    render(
      <DataTable
        data={[{ id: 'treatment-51', patient: 'Patient 51' }]}
        columns={[{ key: 'patient', label: 'Patient' }]}
        showCount
        serverPagination={{
          pageIndex: 1,
          pageCount: 10,
          totalCount: 475,
          onPageChange,
        }}
      />
    )

    expect(screen.getByText('475')).not.toBeNull()
    expect(document.querySelectorAll('tbody tr')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'nextPage' }))
    expect(onPageChange).toHaveBeenCalledWith(2)
  })

  it('sorts with the keyboard and tells the direction to screen readers', () => {
    render(
      <DataTable
        data={[
          { id: '1', patient: 'Zoe', total: '-' },
          { id: '2', patient: 'Ángel', total: '-' },
          { id: '3', patient: 'Beatriz', total: '-' },
        ]}
        columns={[
          { key: 'patient', label: 'Patient' },
          { key: 'computed', label: 'Computed', render: () => 'x' },
        ]}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Patient' }))

    expect(Array.from(document.querySelectorAll('tbody tr')).map((row) => row.children[1].textContent)).toEqual([
      'Ángel', 'Beatriz', 'Zoe',
    ])
    expect(screen.getByRole('columnheader', { name: 'Patient' }).getAttribute('aria-sort')).toBe('ascending')
    expect(screen.queryByRole('button', { name: 'Computed' })).toBeNull()
  })

  it('says that the search found nothing instead of saying that there are no records', () => {
    render(
      <DataTable
        data={[{ id: '1', patient: 'José' }]}
        columns={[{ key: 'patient', label: 'Patient' }]}
        searchKey="patient"
        emptyState={{ title: 'No patients yet' }}
      />
    )

    const search = screen.getByRole('textbox', { name: 'search' })
    fireEvent.change(search, { target: { value: 'jose' } })
    expect(screen.getByText('José')).not.toBeNull()

    fireEvent.change(search, { target: { value: 'zzz' } })
    expect(screen.getByText('noResults')).not.toBeNull()
    expect(screen.queryByText('No patients yet')).toBeNull()
  })

  it('reserves the mobile floating-assistant area beside pagination', () => {
    render(
      <DataTable
        data={Array.from({ length: 2 }, (_, index) => ({
          id: `treatment-${index + 1}`,
          patient: `Patient ${index + 1}`,
        }))}
        columns={[{ key: 'patient', label: 'Patient' }]}
        pageSize={1}
      />
    )

    const pagination = screen.getByTestId('data-table-pagination')
    expect(pagination.classList.contains('pr-24')).toBe(true)
    expect(pagination.classList.contains('sm:pr-4')).toBe(true)
  })
})

describe('DataTable page when the list outside changes', () => {
  type Supply = { id: string; name: string }
  const supplies: Supply[] = Array.from({ length: 120 }, (_, index) => ({ id: `s${index + 1}`, name: `Supply ${index + 1}` }))
  /** What arrives when the list is read again: the same rows in new objects */
  const readAgain = (rows: Supply[]) => rows.map((row) => ({ ...row }))
  const show = (data: Supply[]) => <DataTable data={data} columns={[{ key: 'name', label: 'Name' }]} />
  const next = () => fireEvent.click(screen.getByRole('button', { name: 'nextPage' }))

  it('goes to the first page when a filter leaves other rows', () => {
    const { rerender } = render(show(supplies))
    next()

    // 52 rows, so the second page still exists and showed only the last two
    rerender(show(supplies.filter((_, index) => index < 52)))

    expect(screen.getByText('1 / 2')).not.toBeNull()
    expect(screen.getByText('Supply 1')).not.toBeNull()
  })

  it('goes to the first page when the server filters, and when the page no longer exists', () => {
    const { rerender } = render(show(supplies))
    next()
    rerender(show(readAgain(supplies.slice(0, 80))))
    expect(screen.getByText('1 / 2')).not.toBeNull()

    next()
    rerender(show(supplies.slice(0, 30)))
    expect(screen.getByText('Supply 1')).not.toBeNull()
  })

  it('stays on the page after editing, deleting, adding or reading the list again', () => {
    const { rerender } = render(show(supplies))
    next()

    const edited = readAgain(supplies).map((row) => (row.id === 's60' ? { ...row, name: 'Edited' } : row))
    rerender(show(edited))
    expect(screen.getByText('2 / 3')).not.toBeNull()
    expect(screen.getByText('Edited')).not.toBeNull()

    const deleted = edited.filter((row) => row.id !== 's60')
    rerender(show(deleted))
    expect(screen.getByText('2 / 3')).not.toBeNull()

    rerender(show([{ id: 'new', name: 'New' }, ...deleted]))
    expect(screen.getByText('2 / 3')).not.toBeNull()

    // Somebody else added three meanwhile
    rerender(show([...['a', 'b', 'c'].map((id) => ({ id, name: id })), ...readAgain(deleted)]))
    expect(screen.getByText('2 / 3')).not.toBeNull()
  })

  it('goes to the page before when the only row of the last one is deleted', () => {
    const { rerender } = render(show(supplies.slice(0, 101)))
    next()
    next()
    expect(screen.getByText('3 / 3')).not.toBeNull()

    rerender(show(readAgain(supplies.slice(0, 100))))

    expect(screen.getByText('2 / 2')).not.toBeNull()
  })
})

describe('DataTable by the width of the screen', () => {
  const inTable = vi.fn(() => 'in the table')
  const inCard = vi.fn(() => 'in a card')
  const list = (
    <DataTable
      data={[{ id: '1' }, { id: '2' }]}
      columns={[{ key: 'name', label: 'Name', render: inTable }]}
      mobileColumns={[{ key: 'name', label: 'Name', render: inCard }]}
    />
  )

  /** A screen that can be turned */
  function openOn(device: 'phone' | 'laptop') {
    const watching = new Set<() => void>()
    const media = {
      matches: device === 'phone',
      addEventListener: (_event: string, onChange: () => void) => watching.add(onChange),
      removeEventListener: (_event: string, onChange: () => void) => watching.delete(onChange),
    }
    vi.stubGlobal('matchMedia', () => media)
    const turn = () => act(() => {
      media.matches = !media.matches
      watching.forEach((onChange) => onChange())
    })
    return { turn, watching }
  }

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it.each([
    ['the cards on a phone', 'phone', inCard, inTable],
    ['the table on a laptop', 'laptop', inTable, inCard],
  ] as const)('draws only %s, also the first time', (_name, device, drawn, other) => {
    openOn(device)
    render(list)

    expect(drawn).toHaveBeenCalledTimes(2)
    expect(other).not.toHaveBeenCalled()
  })

  it('changes when the screen is turned, and stops looking when it closes', () => {
    const { turn, watching } = openOn('phone')
    const { unmount } = render(list)

    turn()
    expect(screen.getAllByText('in the table')).toHaveLength(2)
    expect(screen.queryByText('in a card')).toBeNull()
    turn()
    expect(screen.getAllByText('in a card')).toHaveLength(2)

    unmount()
    expect(watching.size).toBe(0)
  })

  it('goes on from what the server drew, which does not know the width', () => {
    const container = document.createElement('div')
    container.innerHTML = renderToString(list)
    expect(container.textContent).toContain('in the table')

    const failed = vi.spyOn(console, 'error')
    openOn('phone')
    render(list, { container, hydrate: true })

    expect(failed).not.toHaveBeenCalled()
    expect(container.textContent).not.toContain('in the table')
    expect(container.textContent).toContain('in a card')
    failed.mockRestore()
  })
})
