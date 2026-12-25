import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Permission } from '@/lib/permissions'

vi.mock('../VoiceRecorder', () => ({ VoiceRecorder: () => null }))

import { EntryAssistant } from './EntryAssistant'

const fetchMock = vi.fn()
const answer = (status: number, body: object) =>
  fetchMock.mockResolvedValueOnce({ ok: status === 200, status, json: async () => body })
const isTaken = (phone = '7221234567') => answer(409, {
  code: 'DUPLICATE_PATIENT_NAME',
  data: { name: 'Eva Sol', same_name: [{ name: 'Eva Sol', phone }] },
})
/** What was sent to save the patient, without what was asked to read each answer */
const sent = () => fetchMock.mock.calls.filter(([url]) => url.startsWith('/api/patients')).map(([, { body }]) => JSON.parse(body))

const press = (testId: string) => act(async () => { fireEvent.click(screen.getByTestId(testId)) })
const question = () => screen.queryByRole('alertdialog', { name: 'same_name.title' })

/** Dictates Eva Sol and gets to where everything is ready to be saved */
async function dictateEva(denied: Permission[] = []) {
  render(
    <EntryAssistant
      open onClose={vi.fn()} clinic={{ id: 'c1', name: 'Centro' }} can={(permission) => !denied.includes(permission)} returnFocus={{ current: null }}
    />
  )
  await press('lara-entry-entity-patient')
  for (const name of ['Eva', 'Sol']) {
    answer(200, { response: '', extracted_value: name, is_valid: true, validation_error: null })
    fireEvent.change(screen.getByTestId('lara-entry-input'), { target: { value: name } })
    await press('lara-entry-submit')
  }
  await press('lara-entry-preview')
}

/** The person reads the question before answering it */
async function askedWhoItIs(phone?: string) {
  isTaken(phone)
  await press('lara-entry-save')
  vi.advanceTimersByTime(1000)
}

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  Element.prototype.scrollTo = vi.fn() as unknown as typeof Element.prototype.scrollTo
  vi.useFakeTimers({ toFake: ['Date'] })
})
afterEach(() => { vi.useRealTimers() })

describe('dictating a patient with the name of another one', () => {
  it('shows the phone of the other one, and saves the same patient when it is somebody else', async () => {
    await dictateEva()
    await askedWhoItIs()
    expect(question()?.textContent).toContain('7221234567')

    answer(200, { data: { id: 'p2' } })
    await press('lara-entry-same-name-save')
    const [first, second] = sent()
    expect(first).toMatchObject({ first_name: 'Eva', last_name: 'Sol', request_id: expect.any(String) })
    expect(second).toEqual({ ...first, allow_same_name: true })
    expect(screen.queryByTestId('lara-entry-success')).not.toBeNull()
  })

  it('goes back to what was dictated, and asks again if the name is still that one', async () => {
    await dictateEva()
    await askedWhoItIs()
    await press('lara-entry-same-name-back')
    expect(question()).toBeNull()
    expect(screen.getByTestId('lara-entry-preview-panel').textContent).toContain('Eva')

    await askedWhoItIs()
    expect(question()).not.toBeNull()
    expect(sent().some((body) => 'allow_same_name' in body)).toBe(false)
  })

  it('does not take the second tap of a hurry as an answer', async () => {
    await dictateEva()
    isTaken()
    await press('lara-entry-save')
    await press('lara-entry-same-name-save')
    expect(sent()).toHaveLength(1)
    expect(question()).not.toBeNull()
  })

  it('can be tried again from the question when the connection drops', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await dictateEva()
    await askedWhoItIs()
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await press('lara-entry-same-name-save')
    expect(question()?.textContent).toContain('problems.unknownSave')

    answer(200, { data: { id: 'p2' } })
    await press('lara-entry-same-name-save')
    expect(new Set(sent().map((body) => body.request_id)).size).toBe(1)
    expect(screen.queryByTestId('lara-entry-success')).not.toBeNull()
  })

  it('does not say that the other one has no phone to who may not see the patients', async () => {
    await dictateEva(['patients.view'])
    await askedWhoItIs('')
    expect(question()).not.toBeNull()
    expect(question()?.textContent).not.toContain('no_phone')
  })
})
