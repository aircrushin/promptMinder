/** @jest-environment node */

import {
  invalidatePublicReadTag,
  resetPublicReadCacheForTests,
  withPublicReadCache,
} from '@/lib/public-read-cache.js'

function createMockWorkersCache() {
  const store = new Map()
  return {
    store,
    match: jest.fn(async (request) => {
      const url = typeof request === 'string' ? request : request.url
      const entry = store.get(url)
      if (!entry) return undefined
      return new Response(entry.body, {
        status: 200,
        headers: entry.headers,
      })
    }),
    put: jest.fn(async (request, response) => {
      const url = typeof request === 'string' ? request : request.url
      store.set(url, {
        body: await response.text(),
        headers: Object.fromEntries(response.headers.entries()),
      })
    }),
  }
}

describe('public read cache', () => {
  const originalCaches = globalThis.caches

  beforeEach(() => {
    resetPublicReadCacheForTests()
    globalThis.caches = { default: createMockWorkersCache() }
  })

  afterEach(() => {
    resetPublicReadCacheForTests()
    if (originalCaches === undefined) {
      delete globalThis.caches
    } else {
      globalThis.caches = originalCaches
    }
  })

  it('reuses a fresh cached value without calling the loader again', async () => {
    const load = jest.fn(async () => ({ tags: ['Writing'] }))

    const first = await withPublicReadCache({
      key: 'public-tags:{}',
      tags: ['public-tags'],
      ttlSeconds: 3600,
      staleSeconds: 60,
      load,
    })
    const second = await withPublicReadCache({
      key: 'public-tags:{}',
      tags: ['public-tags'],
      ttlSeconds: 3600,
      staleSeconds: 60,
      load,
    })

    expect(first).toEqual({ tags: ['Writing'] })
    expect(second).toEqual({ tags: ['Writing'] })
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('returns stale data when the loader fails after the fresh TTL', async () => {
    const load = jest
      .fn()
      .mockResolvedValueOnce(['cached'])
      .mockRejectedValueOnce(new Error('compute quota exceeded'))

    await withPublicReadCache({
      key: 'public-prompts:zh',
      tags: ['public-prompts'],
      ttlSeconds: 1,
      staleSeconds: 3600,
      load,
    })

    const cached = await withPublicReadCache({
      key: 'public-prompts:zh',
      tags: ['public-prompts'],
      ttlSeconds: 1,
      staleSeconds: 3600,
      load: async () => ['cached'],
    })
    expect(cached).toEqual(['cached'])

    const entryKey = [...globalThis.caches.default.store.keys()].find((key) => key.includes('/entry/'))
    const stored = JSON.parse(globalThis.caches.default.store.get(entryKey).body)
    stored.expiresAt = Date.now() - 1000
    stored.staleUntil = Date.now() + 60_000
    globalThis.caches.default.store.set(entryKey, {
      body: JSON.stringify(stored),
      headers: { 'content-type': 'application/json' },
    })
    resetPublicReadCacheForTests()
    globalThis.caches = { default: globalThis.caches.default }

    const stale = await withPublicReadCache({
      key: 'public-prompts:zh',
      tags: ['public-prompts'],
      ttlSeconds: 1,
      staleSeconds: 3600,
      load,
    })

    expect(stale).toEqual(['cached'])
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('invalidates tagged entries so the next read reloads', async () => {
    const load = jest
      .fn()
      .mockResolvedValueOnce(['v1'])
      .mockResolvedValueOnce(['v2'])

    await withPublicReadCache({
      key: 'public-tags:{}',
      tags: ['public-tags'],
      ttlSeconds: 3600,
      load,
    })
    await invalidatePublicReadTag('public-tags')
    const next = await withPublicReadCache({
      key: 'public-tags:{}',
      tags: ['public-tags'],
      ttlSeconds: 3600,
      load,
    })

    expect(next).toEqual(['v2'])
    expect(load).toHaveBeenCalledTimes(2)
  })
})
