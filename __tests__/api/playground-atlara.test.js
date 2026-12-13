/**
 * @jest-environment node
 */

if (typeof Response.json !== 'function') {
  Response.json = function(data, init = {}) {
    return new Response(JSON.stringify(data), {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init.headers || {}),
      },
    })
  }
}

jest.mock('@/lib/db.js', () => ({
  db: {
    select: jest.fn(() => ({
      from: jest.fn(() => ({
        where: jest.fn(() => ({
          limit: jest.fn().mockResolvedValue([]),
        })),
      })),
    })),
  },
}))

jest.mock('@/lib/auth', () => ({
  requireUserId: jest.fn(),
}))

jest.mock('openai', () => {
  return jest.fn().mockImplementation(() => ({
    chat: {
      completions: {
        create: jest.fn(),
      },
    },
  }))
})

const OpenAI = require('openai')
const { POST } = require('@/app/api/playground/run/route')
const { EVALUATION_PROVIDERS } = require('@/lib/prompt-evaluation')
const providerOptions = require('@/components/playground/providerOptions.json')

describe('Playground Atlara provider', () => {
  let mockCreate

  beforeEach(() => {
    jest.clearAllMocks()
    mockCreate = jest.fn().mockResolvedValue({
      choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      model: 'DeepSeek-V4.1-Flash',
    })
    OpenAI.mockImplementation(() => ({
      chat: {
        completions: {
          create: mockCreate,
        },
      },
    }))
  })

  it('应该使用 Atlara 默认地址且不附加其他服务商的 headers', async () => {
    const request = new Request('http://localhost/api/playground/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: 'Hello',
        stream: false,
        settings: {
          apiKey: 'atlara-test',
          provider: 'atlara',
          model: 'DeepSeek-V4.1-Flash',
        },
      }),
    })

    const response = await POST(request)
    const data = await response.json()

    expect(response.status).toBe(200)
    expect(data.output).toBe('ok')
    expect(OpenAI).toHaveBeenCalledWith({
      apiKey: 'atlara-test',
      baseURL: 'https://api.atlara.ai/v1',
    })
  })

  it('没有提供 API Key 时应该拒绝请求，不使用服务器默认 Key', async () => {
    const request = new Request('http://localhost/api/playground/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: 'Hello',
        stream: false,
        settings: {
          provider: 'atlara',
          model: 'DeepSeek-V4.1-Flash',
        },
      }),
    })

    const response = await POST(request)
    const data = await response.json()

    expect(response.status).toBe(400)
    expect(data.error).toBe('Atlara requires your own API key.')
    expect(OpenAI).not.toHaveBeenCalled()
    expect(mockCreate).not.toHaveBeenCalled()
  })

  it('应该出现在 Playground 服务商列表和评测服务商中', () => {
    const option = providerOptions.find((item) => item.value === 'atlara')
    expect(option.baseURL).toBe('https://api.atlara.ai/v1')
    expect(option.models[0].value).toBe('DeepSeek-V4.1-Flash')
    expect(EVALUATION_PROVIDERS).toContain('atlara')
  })
})
