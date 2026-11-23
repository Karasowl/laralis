import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const ENV_KEYS = ['AI_LLM_PROVIDER', 'OPENROUTER_API_KEY', 'AI_LLM_MODEL', 'AI_LLM_REASONING_EFFORT']

async function loadProvider() {
  vi.resetModules()
  const mod = await import('./openrouter')
  return mod
}

function okResponse(message: Record<string, unknown>) {
  return new Response(JSON.stringify({ choices: [{ message }] }), { status: 200 })
}

describe('OpenRouterLLM', () => {
  const saved: Record<string, string | undefined> = {}

  beforeEach(() => {
    ENV_KEYS.forEach((k) => {
      saved[k] = process.env[k]
      delete process.env[k]
    })
    process.env.AI_LLM_PROVIDER = 'openrouter'
    process.env.OPENROUTER_API_KEY = 'test-key'
  })

  afterEach(() => {
    ENV_KEYS.forEach((k) => {
      if (saved[k] === undefined) delete process.env[k]
      else process.env[k] = saved[k]
    })
    vi.unstubAllGlobals()
  })

  it('sends claude-fable-5.2 with high reasoning and no temperature by default', async () => {
    const fetchMock = vi.fn().mockResolvedValue(okResponse({ content: 'ok' }))
    vi.stubGlobal('fetch', fetchMock)
    const { OpenRouterLLM } = await loadProvider()

    const answer = await new OpenRouterLLM().chat([{ role: 'user', content: 'hola' }])

    expect(answer).toBe('ok')
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://openrouter.ai/api/v1/chat/completions')
    const body = JSON.parse(init.body)
    expect(body.model).toBe('anthropic/claude-fable-5.2')
    expect(body.reasoning).toEqual({ effort: 'high' })
    expect(body).not.toHaveProperty('temperature')
    expect(init.headers.Authorization).toBe('Bearer test-key')
  })

  it('parses tool calls and reasoning from function calling responses', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      okResponse({
        content: null,
        reasoning: 'pensando',
        tool_calls: [
          { id: 'call_1', function: { name: 'update_service_price', arguments: '{"service_id":"s1"}' } },
        ],
      })
    )
    vi.stubGlobal('fetch', fetchMock)
    const { OpenRouterLLM } = await loadProvider()

    const result = await new OpenRouterLLM().chatWithFunctions(
      [{ role: 'user', content: 'sube precio' }],
      [{ name: 'update_service_price', description: 'x', parameters: { type: 'object', properties: {} } }]
    )

    expect(result.functionCall).toEqual({
      name: 'update_service_price',
      arguments: { service_id: 's1' },
      toolCallId: 'call_1',
    })
    expect(result.thinkingProcess).toBe('pensando')
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).tool_choice).toBe('auto')
  })

  it('surfaces the upstream status so the route can map it', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ error: { message: 'nope' } }), { status: 404 }))
    vi.stubGlobal('fetch', fetchMock)
    const { OpenRouterLLM } = await loadProvider()

    await expect(new OpenRouterLLM().chat([{ role: 'user', content: 'x' }])).rejects.toThrow(
      /OpenRouter API error: 404 - nope/
    )
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('returns every tool call with the message to send back', async () => {
    const tool_calls = [
      { id: 'a', function: { name: 'query_clinic_data', arguments: '{"table":"patients"}' } },
      { id: 'b', function: { name: 'query_clinic_data', arguments: '{broken' } },
    ]
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(okResponse({ content: null, tool_calls, reasoning_details: [{ signature: 's' }] }))
    )
    const { OpenRouterLLM } = await loadProvider()
    const result = await new OpenRouterLLM().chatWithFunctions([{ role: 'user', content: 'x' }], [])

    expect(result.functionCalls?.map((call) => call.arguments)).toEqual([
      { table: 'patients' },
      { __invalid_arguments: true },
    ])
    expect(result.assistantMessage).toMatchObject({ tool_calls, reasoning_details: [{ signature: 's' }] })
  })

  it('caches the system prompt on Anthropic models', async () => {
    const fetchMock = vi.fn().mockResolvedValue(okResponse({ content: 'ok' }))
    vi.stubGlobal('fetch', fetchMock)
    const { OpenRouterLLM } = await loadProvider()
    await new OpenRouterLLM().chat([
      { role: 'system', content: 'largo' },
      { role: 'user', content: 'x' },
    ])
    const [system, user] = JSON.parse(fetchMock.mock.calls[0][1].body).messages
    expect(system.content[0]).toMatchObject({ text: 'largo', cache_control: { type: 'ephemeral' } })
    expect(user.content).toBe('x')
  })

  it('reports a request blocked by the provider as a refusal', async () => {
    const body = { choices: [{ finish_reason: 'content_filter', message: { content: null, refusal: 'blocked' } }] }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status: 200 })))
    const { OpenRouterLLM } = await loadProvider()
    await expect(
      new OpenRouterLLM().chatWithFunctions([{ role: 'user', content: 'x' }], [])
    ).rejects.toMatchObject({ name: 'LLMRefusalError' })
  })

  it('falls back to high for unknown reasoning effort values', async () => {
    const { resolveReasoningEffort } = await loadProvider()
    expect(resolveReasoningEffort('medium')).toBe('medium')
    expect(resolveReasoningEffort('turbo')).toBe('high')
    expect(resolveReasoningEffort(undefined)).toBe('high')
  })
})
