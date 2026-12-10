/** @jest-environment node */

const sharpMock = jest.fn()

jest.mock('sharp', () => ({
  __esModule: true,
  default: (...args) => sharpMock(...args),
}))

jest.mock('@/lib/auth.js', () => ({
  requireUserId: jest.fn(async () => 'user-1'),
}))

jest.mock('@/lib/supabase-storage.js', () => ({
  getSupabaseStorage: jest.fn(() => ({
    from: () => ({
      upload: jest.fn(),
      getPublicUrl: jest.fn(() => ({ data: { publicUrl: 'https://example.com/img.jpg' } })),
    }),
  })),
}))

import { getSupabaseStorage } from '@/lib/supabase-storage.js'
import sharpStub from '@/lib/sharp-worker-stub.js'
import { POST } from '@/app/api/upload/route.js'

function makeUploadRequest() {
  const formData = new FormData()
  const file = new File([new Uint8Array([1, 2, 3, 4])], 'cover.png', { type: 'image/png' })
  formData.append('image', file)
  return new Request('http://localhost/api/upload', {
    method: 'POST',
    body: formData,
  })
}

describe('POST /api/upload runtime error handling', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    getSupabaseStorage.mockReset()
    getSupabaseStorage.mockImplementation(() => ({
      from: () => ({
        upload: jest.fn(),
        getPublicUrl: jest.fn(() => ({ data: { publicUrl: 'https://example.com/img.jpg' } })),
      }),
    }))
  })

  it('returns 501 with SHARP_UNSUPPORTED_ON_WORKERS even when Supabase storage credentials are absent', async () => {
    getSupabaseStorage.mockImplementation(() => {
      throw new Error('Missing environment variable: SUPABASE_URL')
    })
    sharpMock.mockImplementation((buffer) => sharpStub(buffer))
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {})

    try {
      const response = await POST(makeUploadRequest())
      const body = await response.json()

      expect(response.status).toBe(501)
      expect(body.code).toBe('SHARP_UNSUPPORTED_ON_WORKERS')
      expect(body.error).toMatch(/Cloudflare Workers/i)
      expect(getSupabaseStorage).not.toHaveBeenCalled()
    } finally {
      warnSpy.mockRestore()
    }
  })

  it('initializes Supabase storage after image processing on supported runtimes', async () => {
    const upload = jest.fn(async () => ({ data: { path: 'ok' }, error: null }))
    const getPublicUrl = jest.fn((fileName) => ({ data: { publicUrl: `https://example.com/${fileName}` } }))
    getSupabaseStorage.mockReturnValueOnce({
      from: () => ({ upload, getPublicUrl }),
    })
    sharpMock.mockImplementation(() => ({
      metadata: async () => ({ width: 800, height: 600, format: 'png' }),
      resize: () => ({
        webp: () => ({ toBuffer: async () => Buffer.from('webp') }),
        jpeg: () => ({ toBuffer: async () => Buffer.from('jpeg') }),
      }),
    }))

    const response = await POST(makeUploadRequest())
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(getSupabaseStorage).toHaveBeenCalledTimes(1)
    expect(upload).toHaveBeenCalledTimes(4)
    expect(body.url).toMatch(/^https:\/\/example\.com\/\d+\.jpg$/)
    expect(body.metadata).toEqual({ width: 800, height: 600, format: 'png' })
  })

  it('preserves generic 500 response for unexpected failures', async () => {
    sharpMock.mockImplementation(() => ({
      metadata: () => Promise.reject(new Error('corrupted image header')),
    }))
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {})

    try {
      const response = await POST(makeUploadRequest())
      const body = await response.json()

      expect(response.status).toBe(500)
      expect(body).toEqual({ error: 'Failed to upload file' })
    } finally {
      errorSpy.mockRestore()
    }
  })
})
