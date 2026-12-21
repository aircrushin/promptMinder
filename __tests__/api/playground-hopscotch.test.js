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

describe('Playground Hopscotch provider', () => {
  let mockCreate

  beforeEach(() => {
    jest.clearAllMocks()
    mockCreate = jest.fn().mockResolvedValue({
      choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      model: 'z-ai/glm-5.3',
    })
    OpenAI.mockImplementation(() => ({
      chat: {
        completions: {
          create: mockCreate,
        },
      },
    }))
  })

  it('应该使用 Hopscotch 默认地址且不附加其他服务商的 headers', async () => {
    const request = new Request('http://localhost/api/playground/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: 'Hello',
        stream: false,
        settings: {
          apiKey: 'hs-test',
          provider: 'hopscotch',
          model: 'z-ai/glm-5.3',
        },
      }),
    })

    const response = await POST(request)
    const data = await response.json()

    expect(response.status).toBe(200)
    expect(data.output).toBe('ok')
    expect(OpenAI).toHaveBeenCalledWith({
      apiKey: 'hs-test',
      baseURL: 'https://api.hopscotchlabs.ai/v1',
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
          provider: 'hopscotch',
          model: 'z-ai/glm-5.3',
        },
      }),
    })

    const response = await POST(request)
    const data = await response.json()

    expect(response.status).toBe(400)
    expect(data.error).toBe('Hopscotch requires your own API key.')
    expect(OpenAI).not.toHaveBeenCalled()
    expect(mockCreate).not.toHaveBeenCalled()
  })

  it('应该出现在 Playground 服务商列表和评测服务商中', () => {
    const option = providerOptions.find((item) => item.value === 'hopscotch')
    expect(option.baseURL).toBe('https://api.hopscotchlabs.ai/v1')
    expect(option.models[0].value).toBe('z-ai/glm-5.3')
    expect(EVALUATION_PROVIDERS).toContain('hopscotch')
  })
})
