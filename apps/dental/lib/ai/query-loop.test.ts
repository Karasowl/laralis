import { describe, expect, it, vi } from 'vitest'
import { answeredTurns, runQueryLoop } from './query-loop'
import { INVALID_ARGUMENTS_KEY, type FunctionCall, type LLMProvider, type LLMResponse, type Message } from './types'

const card = (call: FunctionCall) => ({ id: 'card', action: call.name, params: call.arguments, preview: { changes: [] } })

function setup(responses: LLMResponse[], extra: Record<string, unknown> = {}) {
  const seen: Array<{ messages: Message[]; toolChoice?: string }> = []
  let index = 0
  const llm = {
    chatWithFunctions: vi.fn(async (messages: Message[], _fns: unknown, options: { toolChoice?: string }) => {
      seen.push({ messages: [...messages], toolChoice: options.toolChoice })
      return responses[Math.min(index++, responses.length - 1)]
    }),
  } as unknown as LLMProvider
  const executeData = vi.fn(async () => '{"total_matched":3}')
  const run = () =>
    runQueryLoop({
      llm,
      messages: [{ role: 'user', content: 'hola' }],
      functions: [],
      isAction: (name) => name === 'update_service_price',
      isData: (name) => name === 'query_clinic_data',
      executeData,
      prepareAction: async (call: FunctionCall) => card(call) as never,
      ...extra,
    })
  return { run, seen, executeData }
}

const search = (id: string): LLMResponse => {
  const call = { name: 'query_clinic_data', arguments: { table: 'patients' }, toolCallId: id }
  return {
    content: null,
    functionCall: call,
    functionCalls: [call],
    assistantMessage: {
      role: 'assistant',
      content: null,
      tool_calls: [{ id, type: 'function', function: { name: call.name, arguments: '{}' } }],
      reasoning_details: [{ signature: 's' }],
    },
  }
}

describe('runQueryLoop', () => {
  it('searches, gives the results back with the reasoning blocks, and answers', async () => {
    const { run, seen, executeData } = setup([search('a'), search('b'), { content: 'Son 3' }])
    expect((await run()).answer).toBe('Son 3')
    expect(executeData).toHaveBeenCalledTimes(2)
    const last = seen[2].messages
    expect(last.map((m) => m.role)).toEqual(['user', 'assistant', 'tool', 'assistant', 'tool'])
    expect(last[1].reasoning_details).toEqual([{ signature: 's' }])
    expect(last[2]).toMatchObject({ tool_call_id: 'a', content: '{"total_matched":3}' })
  })

  it('runs several searches of the same turn', async () => {
    const turn = search('a')
    turn.functionCalls = [turn.functionCalls![0], { ...turn.functionCalls![0], toolCallId: 'b' }]
    const { run, seen } = setup([turn, { content: 'ok' }])
    await run()
    expect(seen[1].messages.filter((m) => m.role === 'tool').map((m) => m.tool_call_id)).toEqual(['a', 'b'])
  })

  it('returns an action for the user to confirm, without executing it', async () => {
    const call = { name: 'update_service_price', arguments: { service_id: 's' } }
    const { run, executeData } = setup([{ content: '', functionCall: call }])
    expect((await run()).action).toEqual(card(call))
    expect(executeData).not.toHaveBeenCalled()
  })

  it('gives the reason back when the action cannot be done, so the model corrects it', async () => {
    const wrong = { name: 'update_service_price', arguments: { service_id: 'x' }, toolCallId: 'a' }
    const right = { name: 'update_service_price', arguments: { service_id: 's' }, toolCallId: 'b' }
    const prepareAction = vi.fn(async (call: FunctionCall) =>
      call.arguments.service_id === 's' ? card(call) : { error: 'No service with that id' }
    )
    const { run, seen } = setup([{ content: null, functionCall: wrong }, { content: 'Va', functionCall: right }], { prepareAction })
    expect(await run()).toMatchObject({ answer: 'Va', action: card(right) })
    expect(seen[1].messages[2]).toMatchObject({ role: 'tool', tool_call_id: 'a', content: '{"error":"No service with that id"}' })
  })

  it('never drops a second change in silence', async () => {
    const calls = ['s1', 's2'].map((id) => ({ name: 'update_service_price', arguments: { service_id: id }, toolCallId: id }))
    const { run, seen } = setup([{ content: 'Los dos', functionCalls: calls }, { content: 'Primero s1', functionCall: calls[0] }])
    expect(await run()).toMatchObject({ answer: 'Primero s1', action: card(calls[0]) })
    expect(seen[1].messages.filter((m) => m.role === 'tool').map((m) => m.content).join()).toMatch(/one change per answer/i)
  })

  it('stops asking the model once the person stops the question', async () => {
    const controller = new AbortController()
    const { run, seen } = setup([search('a'), { content: 'tarde' }], {
      signal: controller.signal,
      executeData: async () => {
        controller.abort()
        return '{}'
      },
    })
    await expect(run()).rejects.toThrow()
    expect(seen).toHaveLength(1)
  })

  it('does not suggest an action with malformed arguments', async () => {
    const call = { name: 'update_service_price', arguments: { [INVALID_ARGUMENTS_KEY]: true } }
    const { run } = setup([{ content: null, functionCall: call }, { content: 'No pude' }])
    expect(await run()).toMatchObject({ answer: 'No pude', action: undefined })
  })

  it('forces an answer after the maximum number of rounds', async () => {
    const { run, seen } = setup([search('a'), search('b'), { content: 'hasta aquí' }], { maxRounds: 2 })
    expect((await run()).answer).toBe('hasta aquí')
    expect(seen.map((call) => call.toolChoice)).toEqual(['auto', 'auto', 'none'])
  })

  it('forces an answer when time runs out', async () => {
    let clock = 0
    const { run, seen } = setup([search('a'), { content: 'listo' }], {
      now: () => (clock += 100_000),
    })
    await run()
    expect(seen[seen.length - 1].toolChoice).toBe('none')
  })

  it('fails instead of showing an empty answer', async () => {
    await expect(setup([{ content: '  ' }]).run()).rejects.toThrow(/empty answer/)
  })
})

describe('answeredTurns', () => {
  it('drops failed questions and empty turns, keeps the rest in order', () => {
    const turn = (role: string, content: string) => ({ role, content })
    expect(
      answeredTurns([
        turn('user', 'a'),
        turn('assistant', 'A'),
        turn('user', 'falló'),
        turn('user', 'b'),
        turn('assistant', 'B'),
        turn('user', 'sin texto'),
        turn('assistant', ''),
      ]).map((item) => item.content)
    ).toEqual(['a', 'A', 'b', 'B'])
  })
})
