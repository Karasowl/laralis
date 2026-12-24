import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from './chat-api'
import { useLaraChat } from './use-lara-chat'

vi.mock('next-intl', () => ({ useLocale: () => 'es', useTranslations: () => (key: string) => key }))
vi.mock('./chat-api', async (original) => ({
  ...(await original<typeof api>()),
  loadConversation: vi.fn(),
  listSessions: vi.fn(async () => []),
  createSession: vi.fn(async () => ({ id: 'new', title: 'Nueva', created_at: '2026-12-23', updated_at: '2026-12-23' })),
  addMessage: vi.fn(async () => 'saved'),
  nameSession: vi.fn(async () => ({ id: 'new', title: 'Nueva', created_at: '', updated_at: '' })),
  askLara: vi.fn(),
  confirmAction: vi.fn(),
  closeSuggestion: vi.fn(async () => ({})),
  renameSession: vi.fn(async () => ({})),
}))

const mocked = vi.mocked(api)
const old = {
  session: { id: 'old', title: 'Ayer', created_at: '2026-12-22', updated_at: '2026-12-22' },
  messages: [
    { id: 'm1', role: 'user' as const, content: '¿Cuánto gané ayer?' },
    { id: 'm2', role: 'assistant' as const, content: '$500.00' },
  ],
}
const suggestion = { id: 's1', action: 'update_service_price' as const, params: {}, preview: { changes: [] } }
const withCard = {
  session: old.session,
  messages: [{ id: 'm3', role: 'assistant' as const, content: 'Te propongo esto', metadata: { suggestedAction: suggestion } }],
}
const saved = vi.fn()
const texts = (chat: { messages: Array<{ text: string }> }) => chat.messages.map((message) => message.text)

describe('useLaraChat', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocked.askLara.mockImplementation(async () => ({ text: 'Respuesta', metadata: {} }))
  })

  it('keeps a question asked before the last conversation arrives, and asks it with what was said', async () => {
    let arrive = (_value: typeof old) => {}
    mocked.loadConversation.mockReturnValue(new Promise((resolve) => (arrive = resolve)))
    const { result } = renderHook(() => useLaraChat('clinic', 'kimi-k2-thinking', saved))

    act(() => void result.current.ask('¿Y hoy?'))
    expect(texts(result.current)).toEqual(['¿Y hoy?'])
    expect(mocked.askLara).not.toHaveBeenCalled()

    await act(async () => arrive(old))
    await waitFor(() => expect(result.current.busy).toBe(false))
    expect(texts(result.current)).toEqual(['¿Cuánto gané ayer?', '$500.00', '¿Y hoy?', 'Respuesta'])
    expect(mocked.askLara.mock.calls[0][0].conversationHistory).toEqual([
      { role: 'user', content: '¿Cuánto gané ayer?' },
      { role: 'assistant', content: '$500.00' },
    ])
    await waitFor(() => expect(mocked.addMessage).toHaveBeenCalledTimes(2))
    expect(mocked.addMessage.mock.calls.map(([session]) => session)).toEqual(['old', 'old'])
    expect(mocked.createSession).not.toHaveBeenCalled()
  })

  it('asks again without repeating the question', async () => {
    mocked.loadConversation.mockResolvedValue({ session: null, messages: [] })
    mocked.askLara.mockRejectedValueOnce(new api.ChatError('cut'))
    const { result } = renderHook(() => useLaraChat('clinic', 'kimi-k2-thinking', saved))
    await waitFor(() => expect(result.current.loading).toBe(false))

    await act(async () => void result.current.ask('¿Cómo va el mes?'))
    await waitFor(() => expect(result.current.problem).toBe('cut'))
    await act(async () => result.current.retry())
    await waitFor(() => expect(texts(result.current)).toEqual(['¿Cómo va el mes?', 'Respuesta']))
    expect(result.current.problem).toBeNull()
    expect(mocked.addMessage.mock.calls.map((call) => call[2])).toEqual(['¿Cómo va el mes?', 'Respuesta'])
  })

  it('goes on in the conversation where it was asked when the person opens another', async () => {
    mocked.loadConversation.mockResolvedValue({ session: null, messages: [] })
    let answer = (_value: { text: string; metadata: object }) => {}
    mocked.askLara.mockReturnValue(new Promise((resolve) => (answer = resolve)))
    const { result } = renderHook(() => useLaraChat('clinic', 'kimi-k2-thinking', saved))
    await waitFor(() => expect(result.current.loading).toBe(false))

    await act(async () => void result.current.ask('Pregunta larga'))
    act(() => result.current.startNew())
    expect(texts(result.current)).toEqual([])
    await act(async () => answer({ text: 'Tardó, pero llegó', metadata: {} }))
    expect(texts(result.current)).toEqual([])
    await waitFor(() => expect(mocked.addMessage).toHaveBeenCalledTimes(2))
    expect(mocked.addMessage.mock.calls[1][2]).toBe('Tardó, pero llegó')
  })

  it('writes the result of a card in its conversation, also when the person already left it', async () => {
    mocked.loadConversation.mockResolvedValue(withCard)
    let finish = (_note: string) => {}
    mocked.confirmAction.mockReturnValue(new Promise((resolve) => (finish = resolve)))
    const { result } = renderHook(() => useLaraChat('clinic', 'kimi-k2-thinking', saved))
    await waitFor(() => expect(result.current.messages).toHaveLength(1))
    const { id } = result.current.messages[0]

    // Two quick taps confirm it once
    act(() => {
      void result.current.confirmCard(id)
      void result.current.confirmCard(id)
    })
    expect(result.current.messages[0].card?.saving).toBe(true)
    act(() => result.current.startNew())
    await act(async () => finish('Listo'))

    expect(texts(result.current)).toEqual([])
    expect(mocked.confirmAction).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(mocked.addMessage).toHaveBeenCalledTimes(1))
    expect(mocked.addMessage.mock.calls[0].slice(0, 3)).toEqual(['old', 'assistant', 'Listo'])
    expect(mocked.closeSuggestion).toHaveBeenCalledWith('old', 'm3')
    expect(saved).toHaveBeenCalled()
  })

  it('does not say that nothing changed when the answer of the save was lost', async () => {
    mocked.loadConversation.mockResolvedValue(withCard)
    mocked.confirmAction.mockRejectedValueOnce(new api.ActionFailure('OFFLINE', true)).mockRejectedValueOnce(new api.ActionFailure('DATA_CHANGED', false))
    const { result } = renderHook(() => useLaraChat('clinic', 'kimi-k2-thinking', saved))
    await waitFor(() => expect(result.current.messages).toHaveLength(1))
    const { id } = result.current.messages[0]

    await act(async () => void (await result.current.confirmCard(id)))
    expect(result.current.messages[0].card).toMatchObject({ saving: false, problem: 'OFFLINE' })
    // Someone leaves and comes back: the doubt is still there
    act(() => result.current.startNew())
    await act(async () => result.current.open('old'))
    expect(mocked.loadConversation).toHaveBeenCalledTimes(1)

    // The first try did save it, so "the data changed, nothing was saved" would be false
    await act(async () => void (await result.current.confirmCard(id)))
    expect(result.current.messages[0].card?.problem).toBe('PARTIALLY_SAVED')
    act(() => result.current.rejectCard(id))
    expect(texts(result.current)).toEqual(['Te propongo esto', 'results.unsure'])
  })

  it('keeps the title the person wrote while the first answer arrived', async () => {
    mocked.loadConversation.mockResolvedValue({ session: null, messages: [] })
    let answer = (_value: { text: string; metadata: object }) => {}
    mocked.askLara.mockReturnValue(new Promise((resolve) => (answer = resolve)))
    const { result } = renderHook(() => useLaraChat('clinic', 'kimi-k2-thinking', saved))
    await waitFor(() => expect(result.current.loading).toBe(false))
    await act(async () => void result.current.ask('¿Cómo va el mes?'))
    await waitFor(() => expect(result.current.sessionId).toBe('new'))
    await act(async () => result.current.rename('new', 'Diciembre'))
    await act(async () => answer({ text: 'Bien', metadata: {} }))
    await waitFor(() => expect(mocked.addMessage).toHaveBeenCalledTimes(2))
    expect(mocked.nameSession).not.toHaveBeenCalled()
  })

  it('says that nothing changed when the person rejects a card without confirming it', async () => {
    mocked.loadConversation.mockResolvedValue(withCard)
    const { result } = renderHook(() => useLaraChat('clinic', 'kimi-k2-thinking', saved))
    await waitFor(() => expect(result.current.messages).toHaveLength(1))
    act(() => result.current.rejectCard(result.current.messages[0].id))
    expect(texts(result.current)).toEqual(['Te propongo esto', 'results.cancelled'])
    expect(mocked.confirmAction).not.toHaveBeenCalled()
  })
})
