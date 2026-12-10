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
  })

  it('returns 501 with SHARP_UNSUPPORTED_ON_WORKERS when running against the Workers sharp stub', async () => {
    sharpMock.mockImplementation((buffer) => sharpStub(buffer))
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {})

    try {
      const response = await POST(makeUploadRequest())
      const body = await response.json()

      expect(response.status).toBe(501)
      expect(body.code).toBe('SHARP_UNSUPPORTED_ON_WORKERS')
      expect(body.error).toMatch(/Cloudflare Workers/i)
    } finally {
      warnSpy.mockRestore()
    }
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
