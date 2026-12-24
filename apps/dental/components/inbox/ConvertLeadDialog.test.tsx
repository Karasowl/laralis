import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ConvertLeadDialog } from './ConvertLeadDialog'

const fetchMock = vi.fn()
const onOpenChange = vi.fn()
const onConverted = vi.fn(async () => {})

const answer = (status: number, body: object) =>
  fetchMock.mockResolvedValueOnce({ ok: status === 200, status, json: async () => body })
const isTaken = () => answer(409, {
  code: 'DUPLICATE_PATIENT_NAME',
  data: { name: 'Eva Sol', same_name: [{ name: 'Eva Sol', phone: '7221234567' }] },
})
const sent = () => fetchMock.mock.calls.map(([, { body }]) => JSON.parse(body))

const press = (name: string) => act(async () => { fireEvent.click(screen.getByRole('button', { name })) })
const question = () => screen.queryByRole('dialog', { name: 'same_name.title' })

/** The person reads the question before answering it. What is touched at once was for the window before */
async function askedWhoItIs() {
  isTaken()
  await press('confirm')
  vi.advanceTimersByTime(1000)
}

beforeEach(() => {
  vi.clearAllMocks()
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  vi.useFakeTimers({ toFake: ['Date'] })
  render(
    <ConvertLeadDialog
      open onOpenChange={onOpenChange} conversationId="c1" defaultName="Eva Sol" defaultPhone="5550001111" onConverted={onConverted}
    />
  )
})
afterEach(() => { vi.useRealTimers() })

describe('making a patient of somebody with the name of another one', () => {
  it('shows the phone of the other one, and saves them when it is somebody else', async () => {
    await askedWhoItIs()
    expect(question()?.textContent).toContain('7221234567')

    answer(200, { data: { alreadyLinked: false } })
    await press('same_name.save')
    expect(sent()).toEqual([
      { conversationId: 'c1', firstName: 'Eva', lastName: 'Sol', phone: '5550001111' },
      { conversationId: 'c1', firstName: 'Eva', lastName: 'Sol', phone: '5550001111', allowSameName: true },
    ])
    expect(onConverted).toHaveBeenCalledTimes(1)
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('goes back to what was written without saving anything', async () => {
    await askedWhoItIs()
    await press('same_name.back')
    expect(question()).toBeNull()
    expect(sent()).toHaveLength(1)
    expect(onOpenChange).not.toHaveBeenCalled()
    expect((screen.getByTestId('inbox-convert-last-name') as HTMLInputElement).value).toBe('Sol')
  })

  it('sends one answer when the button is touched twice', async () => {
    const twice = (name: string) => act(async () => {
      const button = screen.getByRole('button', { name })
      fireEvent.click(button)
      fireEvent.click(button)
    })
    isTaken()
    await twice('confirm')
    expect(sent()).toHaveLength(1)

    vi.advanceTimersByTime(1000)
    answer(200, { data: { alreadyLinked: false } })
    await twice('same_name.save')
    expect(sent()).toHaveLength(2)
    expect(onConverted).toHaveBeenCalledTimes(1)
  })

  it('can be tried again from the question when the connection drops', async () => {
    await askedWhoItIs()
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await press('same_name.save')
    expect(question()).not.toBeNull()

    // It had been saved, and the server says so
    answer(200, { data: { alreadyLinked: true } })
    await press('same_name.save')
    expect(sent().at(-1)).toMatchObject({ allowSameName: true })
    expect(onConverted).toHaveBeenCalledTimes(1)
  })
})
