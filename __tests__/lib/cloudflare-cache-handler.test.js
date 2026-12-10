/** @jest-environment node */

import createWorkersCacheApiHandler, {
  WorkersCacheApiHandler,
} from '@/lib/cloudflare-cache-handler.js'

function createMockWorkersCache() {
  const store = new Map()
  return {
    store,
    match: jest.fn(async (request) => {
      const url = typeof request === 'string' ? request : request.url
      const entry = store.get(url)
      if (!entry) return undefined
      return new Response(entry.body, {
        status: entry.status,
        headers: entry.headers,
      })
    }),
    put: jest.fn(async (request, response) => {
      expect(request.method).toBe('GET')
      const body = await response.text()
      store.set(request.url, {
        body,
        status: response.status,
        headers: Object.fromEntries(response.headers.entries()),
      })
    }),
    delete: jest.fn(async (request) => {
      const url = typeof request === 'string' ? request : request.url
      return store.delete(url)
    }),
  }
}

describe('WorkersCacheApiHandler (zero-KV Cloudflare Cache API adapter)', () => {
  it('factory returns a valid vinext CacheHandler synchronously', () => {
    const handler = createWorkersCacheApiHandler({ options: { appPrefix: 'test' } })
    expect(handler).toBeInstanceOf(WorkersCacheApiHandler)
    expect(typeof handler.get).toBe('function')
    expect(typeof handler.set).toBe('function')
    expect(typeof handler.revalidateTag).toBe('function')
  })

  it('writes to L2 Cache API with public max-age and registers waitUntil, then serves cold isolate hits', async () => {
    const mockCache = createMockWorkersCache()
    const waitUntil = jest.fn()
    const writer = new WorkersCacheApiHandler({
      cache: mockCache,
      appPrefix: 'prompt-minder',
      getExecutionContext: () => ({ waitUntil }),
    })

    const value = {
      kind: 'FETCH',
      data: { headers: {}, body: JSON.stringify({ v: { ok: true } }), url: 'k1' },
      tags: ['public-prompts'],
      revalidate: 3600,
    }

    await writer.set('k1', value, { tags: ['public-prompts'], revalidate: 3600 })
    // First L2 write initializes the PoP epoch sentinel once, then writes the entry.
    expect(mockCache.put).toHaveBeenCalledTimes(2)
    expect(waitUntil).toHaveBeenCalled()

    const storedEpoch = mockCache.store.get(writer._epochUrl())
    const stored = mockCache.store.get(writer._entryUrl('k1'))
    expect(storedEpoch?.status).toBe(200)
    expect(stored?.status).toBe(200)
    expect(stored.headers['cache-control']).toMatch(/^public, max-age=\d+$/)

    // Subsequent writes reuse the active L2 epoch sentinel (only 1 put per entry).
    await writer.set('k2', value, { tags: ['public-prompts'], revalidate: 3600 })
    expect(mockCache.put).toHaveBeenCalledTimes(3)

    // Cold isolate (empty L1 memory) reads from L2 Cache API.
    const reader = new WorkersCacheApiHandler({
      cache: mockCache,
      appPrefix: 'prompt-minder',
    })
    const hit = await reader.get('k1')
    expect(hit).not.toBeNull()
    expect(hit.cacheState).toBeUndefined()
    expect(hit.value).toEqual(value)
    expect(hit.cacheControl).toEqual({ revalidate: 3600 })
  })

  it('round-trips binary ArrayBuffer fields for APP_PAGE, APP_ROUTE, and IMAGE across L2', async () => {
    const mockCache = createMockWorkersCache()
    const writer = new WorkersCacheApiHandler({ cache: mockCache })

    const rscBytes = new Uint8Array([1, 2, 3, 4, 5]).buffer
    const routeBytes = new Uint8Array([9, 8, 7]).buffer
    const imageBytes = new Uint8Array([255, 0, 128]).buffer

    await writer.set(
      'page-key',
      {
        kind: 'APP_PAGE',
        html: '<html>ok</html>',
        rscData: rscBytes,
        headers: { 'content-type': 'text/html' },
        postponed: undefined,
        status: 200,
      },
      { revalidate: 3600 }
    )
    await writer.set(
      'route-key',
      { kind: 'APP_ROUTE', body: routeBytes, status: 200, headers: {} },
      { revalidate: 3600 }
    )
    await writer.set(
      'image-key',
      { kind: 'IMAGE', etag: 'e1', buffer: imageBytes, extension: 'png' },
      { revalidate: 3600 }
    )

    const reader = new WorkersCacheApiHandler({ cache: mockCache })
    const pageHit = await reader.get('page-key')
    const routeHit = await reader.get('route-key')
    const imageHit = await reader.get('image-key')

    expect(Array.from(new Uint8Array(pageHit.value.rscData))).toEqual([1, 2, 3, 4, 5])
    expect(Array.from(new Uint8Array(routeHit.value.body))).toEqual([9, 8, 7])
    expect(Array.from(new Uint8Array(imageHit.value.buffer))).toEqual([255, 0, 128])
  })

  it('supports SWR stale responses and hard expiry based on timestamps', async () => {
    const mockCache = createMockWorkersCache()
    const handler = new WorkersCacheApiHandler({ cache: mockCache })
    const now = Date.now()

    await handler.set(
      'stale-key',
      { kind: 'FETCH', data: { headers: {}, body: '{}', url: 'stale-key' }, revalidate: 10 },
      { revalidate: 10, timestamp: now - 20_000 }
    )
    const staleHit = await handler.get('stale-key')
    expect(staleHit.cacheState).toBe('stale')

    await handler.set(
      'expired-key',
      { kind: 'FETCH', data: { headers: {}, body: '{}', url: 'expired-key' }, revalidate: 10 },
      { cacheControl: { revalidate: 10, expire: 15 }, timestamp: now - 20_000 }
    )
    const expiredHit = await handler.get('expired-key')
    expect(expiredHit).toBeNull()
    expect(mockCache.delete).toHaveBeenCalled()
  })

  it('skips storing when revalidate is 0', async () => {
    const mockCache = createMockWorkersCache()
    const handler = new WorkersCacheApiHandler({ cache: mockCache })

    await handler.set(
      'no-store-key',
      { kind: 'FETCH', data: { headers: {}, body: '{}', url: 'no-store-key' }, revalidate: 0 },
      { revalidate: 0 }
    )

    expect(mockCache.put).not.toHaveBeenCalled()
    expect(await handler.get('no-store-key')).toBeNull()
  })

  it('blocks cross-handler cache refills while a revocation fence is active', async () => {
    const mockCache = createMockWorkersCache()
    const writer = new WorkersCacheApiHandler({ cache: mockCache })
    const invalidator = new WorkersCacheApiHandler({ cache: mockCache })
    const reader = new WorkersCacheApiHandler({ cache: mockCache })
    const tag = 'shared-prompt:revocation-race'
    const oldValue = {
      kind: 'FETCH',
      data: { headers: {}, body: 'public-before-revocation', url: 'race-entry' },
      revalidate: 3600,
    }

    await writer.set('race-entry', oldValue, { tags: [tag], revalidate: 3600 })
    await invalidator.revalidateTag(tag, { expire: 0, revocation: true })

    // A read that began before the database mutation can still return the old
    // value to the route, but its subsequent cache write is fenced off.
    expect(await reader.get('race-entry')).toBeNull()
    await reader.set(
      'race-entry',
      { ...oldValue, data: { ...oldValue.data, body: 'public-refill-during-revocation' } },
      { tags: [tag], revalidate: 3600, timestamp: Date.now() + 1 }
    )
    expect(await reader.get('race-entry')).toBeNull()

    // The post-commit hard marker renews the bounded fence, so a delayed read
    // that started before the mutation cannot refill the cache afterward.
    await invalidator.revalidateTag(tag, { expire: 0, revocation: true })
    await reader.set(
      'race-entry',
      { ...oldValue, data: { ...oldValue.data, body: 'post-commit-refill' } },
      { tags: [tag], revalidate: 3600, timestamp: Date.now() + 10 }
    )
    expect(await reader.get('race-entry')).toBeNull()
  })

  it('preserves a revocation fence across later stale invalidations in another handler', async () => {
    const mockCache = createMockWorkersCache()
    const tag = 'shared-prompt:fence-preservation'
    const writer = new WorkersCacheApiHandler({ cache: mockCache })
    await writer.set(
      'fence-preservation-entry',
      { kind: 'FETCH', data: { headers: {}, body: 'before-fence', url: 'fence-preservation-entry' }, revalidate: 3600 },
      { tags: [tag], revalidate: 3600 }
    )

    await new WorkersCacheApiHandler({ cache: mockCache }).revalidateTag(tag, {
      expire: 0,
      revocation: true,
    })
    await new WorkersCacheApiHandler({ cache: mockCache }).revalidateTag(tag, { expire: 86400 })

    const delayedReader = new WorkersCacheApiHandler({ cache: mockCache })
    await delayedReader.set(
      'fence-preservation-entry',
      { kind: 'FETCH', data: { headers: {}, body: 'delayed-refill', url: 'fence-preservation-entry' }, revalidate: 3600 },
      { tags: [tag], revalidate: 3600 }
    )
    expect(await delayedReader.get('fence-preservation-entry')).toBeNull()
  })

  it('preserves the fence when a concurrent stale invalidation resumes after revocation', async () => {
    const mockCache = createMockWorkersCache()
    const tag = 'shared-prompt:fence-concurrency'
    const writer = new WorkersCacheApiHandler({ cache: mockCache })
    await writer.set(
      'fence-concurrency-entry',
      { kind: 'FETCH', data: { headers: {}, body: 'before-fence', url: 'fence-concurrency-entry' }, revalidate: 3600 },
      { tags: [tag], revalidate: 3600 }
    )

    const tagUrl = writer._tagUrl(tag)
    let pauseNextTagWrite = true
    let releaseStaleWrite
    let staleWriteStarted
    const staleWriteStartedPromise = new Promise((resolve) => {
      staleWriteStarted = resolve
    })
    const releaseStaleWritePromise = new Promise((resolve) => {
      releaseStaleWrite = resolve
    })
    const raceCache = {
      match: mockCache.match,
      put: jest.fn(async (request, response) => {
        if (pauseNextTagWrite && request.url === tagUrl) {
          pauseNextTagWrite = false
          const body = await response.text()
          staleWriteStarted()
          await releaseStaleWritePromise
          return mockCache.put(
            request,
            new Response(body, { status: 200, headers: { 'Content-Type': 'application/json' } })
          )
        }
        return mockCache.put(request, response)
      }),
      delete: mockCache.delete,
    }

    const staleInvalidation = new WorkersCacheApiHandler({ cache: raceCache }).revalidateTag(tag, { expire: 86400 })
    await staleWriteStartedPromise
    await new WorkersCacheApiHandler({ cache: raceCache }).revalidateTag(tag, {
      expire: 0,
      revocation: true,
    })
    releaseStaleWrite()
    await staleInvalidation

    const delayedReader = new WorkersCacheApiHandler({ cache: raceCache })
    await delayedReader.set(
      'fence-concurrency-entry',
      { kind: 'FETCH', data: { headers: {}, body: 'delayed-refill', url: 'fence-concurrency-entry' }, revalidate: 3600 },
      { tags: [tag], revalidate: 3600 }
    )
    expect(await delayedReader.get('fence-concurrency-entry')).toBeNull()
  })

  it('rejects a warmed entry when the revocation marker is evicted after a stale write', async () => {
    const mockCache = createMockWorkersCache()
    const tag = 'shared-prompt:fence-eviction'
    const writer = new WorkersCacheApiHandler({ cache: mockCache })
    const warmedReader = new WorkersCacheApiHandler({ cache: mockCache })
    await writer.set(
      'fence-eviction-entry',
      { kind: 'FETCH', data: { headers: {}, body: 'before-fence', url: 'fence-eviction-entry' }, revalidate: 3600 },
      { tags: [tag], revalidate: 3600 }
    )
    expect((await warmedReader.get('fence-eviction-entry')).value.data.body).toBe('before-fence')

    const tagUrl = writer._tagUrl(tag)
    let pauseNextTagWrite = true
    let releaseStaleWrite
    let staleWriteStarted
    const staleWriteStartedPromise = new Promise((resolve) => {
      staleWriteStarted = resolve
    })
    const releaseStaleWritePromise = new Promise((resolve) => {
      releaseStaleWrite = resolve
    })
    const raceCache = {
      match: mockCache.match,
      put: jest.fn(async (request, response) => {
        if (pauseNextTagWrite && request.url === tagUrl) {
          pauseNextTagWrite = false
          const body = await response.text()
          staleWriteStarted()
          await releaseStaleWritePromise
          return mockCache.put(
            request,
            new Response(body, { status: 200, headers: { 'Content-Type': 'application/json' } })
          )
        }
        return mockCache.put(request, response)
      }),
      delete: mockCache.delete,
    }

    const staleInvalidation = new WorkersCacheApiHandler({ cache: raceCache }).revalidateTag(tag, { expire: 86400 })
    await staleWriteStartedPromise
    const invalidator = new WorkersCacheApiHandler({ cache: raceCache })
    await invalidator.revalidateTag(tag, { expire: 0, revocation: true })
    await raceCache.delete(invalidator._revocationUrl(tag))

    releaseStaleWrite()
    await staleInvalidation
    expect(await warmedReader.get('fence-eviction-entry')).toBeNull()
  })

  it('rejects a revocation when fence persistence fails even after epoch invalidation succeeds', async () => {
    const mockCache = createMockWorkersCache()
    const tag = 'shared-prompt:fence-write-failure'
    const writer = new WorkersCacheApiHandler({ cache: mockCache })
    await writer.set(
      'fence-failure-entry',
      { kind: 'FETCH', data: { headers: {}, body: 'secret', url: 'fence-failure-entry' }, revalidate: 3600 },
      { tags: [tag], revalidate: 3600 }
    )

    const tagUrl = writer._tagUrl(tag)
    const failingCache = {
      match: mockCache.match,
      put: jest.fn(async (request, response) => {
        if (request.url === tagUrl) return undefined
        return mockCache.put(request, response)
      }),
      delete: mockCache.delete,
    }
    const invalidator = new WorkersCacheApiHandler({ cache: failingCache })

    await expect(invalidator.revalidateTag(tag, { expire: 0, revocation: true })).rejects.toMatchObject({
      code: 'CACHE_INVALIDATION_UNCONFIRMED',
    })
    expect(await new WorkersCacheApiHandler({ cache: mockCache }).get('fence-failure-entry')).toBeNull()
  })

  it('keeps rejecting delayed refills after the revocation grace period expires', async () => {
    const mockCache = createMockWorkersCache()
    const start = Date.now()
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(start)
    const writer = new WorkersCacheApiHandler({ cache: mockCache })
    const invalidator = new WorkersCacheApiHandler({ cache: mockCache })
    const reader = new WorkersCacheApiHandler({ cache: mockCache })
    const tag = 'shared-prompt:fence-expiry'

    try {
      await writer.set(
        'fence-expiry-entry',
        { kind: 'FETCH', data: { headers: {}, body: 'before-fence-expiry', url: 'fence-expiry-entry' }, revalidate: 3600 },
        { tags: [tag], revalidate: 3600 }
      )
      await invalidator.revalidateTag(tag, { expire: 0, revocation: true })
      nowSpy.mockReturnValue(start + 120_000)

      await reader.set(
        'fence-expiry-entry',
        { kind: 'FETCH', data: { headers: {}, body: 'delayed-refill', url: 'fence-expiry-entry' }, revalidate: 3600 },
        { tags: [tag], revalidate: 3600 }
      )
      expect(await reader.get('fence-expiry-entry')).toBeNull()
    } finally {
      nowSpy.mockRestore()
    }
  })

  it('propagates stale and hard revalidateTag invalidations across isolates sharing L2 cache', async () => {
    const mockCache = createMockWorkersCache()
    const isolateA = new WorkersCacheApiHandler({ cache: mockCache, tagCacheTtlMs: 0 })
    const isolateB = new WorkersCacheApiHandler({ cache: mockCache, tagCacheTtlMs: 0 })

    const now = Date.now()
    await isolateA.set(
      'share-1',
      { kind: 'FETCH', data: { headers: {}, body: '{"v":1}', url: 'share-1' }, revalidate: 3600 },
      { tags: ['shared-prompt:1'], revalidate: 3600, timestamp: now - 1000 }
    )
    expect((await isolateA.get('share-1')).cacheState).toBeUndefined()

    // Stale invalidation (like revalidateTag(tag, "max")) in isolate B.
    await isolateB.revalidateTag('shared-prompt:1', { expire: 86400 })
    const staleHit = await isolateA.get('share-1')
    expect(staleHit).not.toBeNull()
    expect(staleHit.cacheState).toBe('stale')

    // Hard expiration invalidation in isolate B.
    await isolateB.revalidateTag('shared-prompt:1')
    expect(await isolateA.get('share-1')).toBeNull()
  })

  it('evicts least-recently-used entries from L1 while keeping them readable from L2', async () => {
    const mockCache = createMockWorkersCache()
    const handler = new WorkersCacheApiHandler({
      cache: mockCache,
      maxMemoryCacheSize: 450,
    })

    const payloadA = 'a'.repeat(120)
    const payloadB = 'b'.repeat(120)
    await handler.set(
      'key-a',
      { kind: 'FETCH', data: { headers: {}, body: payloadA, url: 'key-a' }, revalidate: 3600 },
      { revalidate: 3600 }
    )
    await handler.set(
      'key-b',
      { kind: 'FETCH', data: { headers: {}, body: payloadB, url: 'key-b' }, revalidate: 3600 },
      { revalidate: 3600 }
    )

    expect(handler._memoryStore.has('key-a')).toBe(false)
    expect(handler._memoryStore.has('key-b')).toBe(true)

    // Evicted entry still recovers from L2.
    const hitA = await handler.get('key-a')
    expect(hitA?.value?.data?.body).toBe(payloadA)
  })

  it('recovers gracefully from corrupted L2 payloads and Cache API failures', async () => {
    const mockCache = createMockWorkersCache()
    const handler = new WorkersCacheApiHandler({ cache: mockCache })

    // Seed corrupted JSON directly in L2.
    mockCache.store.set(handler._entryUrl('corrupt-key'), {
      body: '{not-valid-json',
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
    expect(await handler.get('corrupt-key')).toBeNull()
    expect(mockCache.delete).toHaveBeenCalled()

    // Throwing Cache API fails closed without crashing instead of retaining
    // unanchored L1-only entries that another handler cannot invalidate.
    const brokenCache = {
      match: jest.fn(async () => {
        throw new Error('cache match boom')
      }),
      put: jest.fn(async () => {
        throw new Error('cache put boom')
      }),
      delete: jest.fn(async () => {
        throw new Error('cache delete boom')
      }),
    }
    const resilient = new WorkersCacheApiHandler({ cache: brokenCache })
    await expect(
      resilient.set(
        'l1-key',
        { kind: 'FETCH', data: { headers: {}, body: 'ok', url: 'l1-key' }, revalidate: 3600 },
        { revalidate: 3600 }
      )
    ).resolves.toBeUndefined()
    expect(resilient._memoryStore.size).toBe(0)
    expect(await resilient.get('l1-key')).toBeNull()
  })

  it('bounds retained tag metadata and prioritizes evicting empty records over active invalidation markers', async () => {
    const mockCache = createMockWorkersCache()
    const handler = new WorkersCacheApiHandler({
      cache: mockCache,
      maxTagCacheEntries: 3,
      tagCacheTtlMs: 60_000,
    })

    const now = Date.now()
    await handler.set(
      'revoked-entry',
      { kind: 'FETCH', data: { headers: {}, body: 'secret', url: 'revoked-entry' }, revalidate: 3600 },
      { tags: ['shared-prompt:revoked'], revalidate: 3600, timestamp: now - 1000 }
    )
    await handler.revalidateTag('shared-prompt:revoked', { expire: 0 })

    // Flood with high-cardinality distinct tag reads whose L2 tag lookups return null.
    for (let i = 0; i < 10; i++) {
      await handler.set(
        `pub-${i}`,
        { kind: 'FETCH', data: { headers: {}, body: `${i}`, url: `pub-${i}` }, revalidate: 3600 },
        { tags: [`shared-prompt:${i}`], revalidate: 3600 }
      )
      const hit = await handler.get(`pub-${i}`)
      expect(hit?.value?.data?.body).toBe(`${i}`)
    }

    expect(handler._tagCache.size).toBeLessThanOrEqual(3)
    expect(handler._tagCache.has('shared-prompt:revoked')).toBe(true)
    expect(await handler.get('revoked-entry')).toBeNull()
  })

  it('fails closed under active marker pressure in L1-only mode (no L2 cache) and preserves fresh writes', async () => {
    const handler = new WorkersCacheApiHandler({
      maxTagCacheEntries: 3,
      tagCacheTtlMs: 60_000,
    })

    const now = Date.now()
    await handler.set(
      'entry-a',
      { kind: 'FETCH', data: { headers: {}, body: 'revoked-secret', url: 'entry-a' }, revalidate: 3600 },
      { tags: ['A'], revalidate: 3600, timestamp: now - 1000 }
    )
    await handler.revalidateTag('A', { expire: 0 })
    await handler.revalidateTag('B', { expire: 0 })
    await handler.revalidateTag('C', { expire: 0 })
    await handler.revalidateTag('D', { expire: 0 })

    expect(handler._tagCache.size).toBeLessThanOrEqual(3)
    expect(await handler.get('entry-a')).toBeNull()

    // Entries written after the evicted marker remain cacheable and readable.
    await handler.set(
      'entry-fresh',
      { kind: 'FETCH', data: { headers: {}, body: 'fresh-body', url: 'entry-fresh' }, revalidate: 3600 },
      { tags: ['A'], revalidate: 3600, timestamp: Date.now() + 1000 }
    )
    const freshHit = await handler.get('entry-fresh')
    expect(freshHit?.value?.data?.body).toBe('fresh-body')
    expect(freshHit?.cacheState).toBeUndefined()
  })

  it('fails closed for L2-retained entries and softTags when marker writes fail and markers are evicted', async () => {
    const mockCache = createMockWorkersCache()
    // Writer populates L2 only; reader has maxMemoryCacheSize: 0 so reads come strictly from L2.
    const writer = new WorkersCacheApiHandler({ cache: mockCache })
    const now = Date.now()
    await writer.set(
      'l2-entry-a',
      { kind: 'FETCH', data: { headers: {}, body: 'secret-l2', url: 'l2-entry-a' }, revalidate: 3600 },
      { tags: ['A'], revalidate: 3600, timestamp: now - 1000 }
    )
    await writer.set(
      'l2-soft-entry',
      { kind: 'FETCH', data: { headers: {}, body: 'soft-secret', url: 'l2-soft-entry' }, revalidate: 3600 },
      { revalidate: 3600, timestamp: now - 1000 }
    )

    // Simulate L2 tag writes failing while L2 reads still return cached entries.
    const failingWriteCache = {
      match: mockCache.match,
      put: jest.fn(async () => {
        throw new Error('cache put failed')
      }),
      delete: mockCache.delete,
    }
    const handler = new WorkersCacheApiHandler({
      cache: failingWriteCache,
      maxMemoryCacheSize: 0,
      maxTagCacheEntries: 3,
      tagCacheTtlMs: 0,
    })

    // First invalidation confirms L2 epoch deletion (delete returns true).
    await handler.revalidateTag('A', { expire: 0 })
    // Subsequent invalidations while L2 puts still fail cannot confirm deletion
    // or rotation once the epoch is absent, so they reject while still updating
    // and bounding local invalidation state.
    await expect(handler.revalidateTag('B', { expire: 0 })).rejects.toMatchObject({
      code: 'CACHE_INVALIDATION_UNCONFIRMED',
    })
    await expect(handler.revalidateTag('C', { expire: 0 })).rejects.toMatchObject({
      code: 'CACHE_INVALIDATION_UNCONFIRMED',
    })
    await expect(handler.revalidateTag('D', { expire: 0 })).rejects.toMatchObject({
      code: 'CACHE_INVALIDATION_UNCONFIRMED',
    })

    expect(handler._tagCache.size).toBeLessThanOrEqual(3)
    expect(await handler.get('l2-entry-a')).toBeNull()
    expect(mockCache.delete).toHaveBeenCalled()
    expect(await handler.get('l2-soft-entry', { softTags: ['A'] })).toBeNull()
  })

  it('preserves newer local markers across failed L2 writes and resetRequestCache', async () => {
    const mockCache = createMockWorkersCache()
    let allowPut = true
    const flakyCache = {
      match: mockCache.match,
      put: jest.fn(async (req, res) => {
        if (!allowPut) throw new Error('cache put failed')
        return mockCache.put(req, res)
      }),
      delete: jest.fn(async (req) => {
        if (!allowPut) throw new Error('cache delete failed')
        return mockCache.delete(req)
      }),
    }
    const handler = new WorkersCacheApiHandler({
      cache: flakyCache,
      maxMemoryCacheSize: 0,
      tagCacheTtlMs: 0,
    })

    const baseTime = Date.now() - 5000
    // Seed an older marker in L2 directly.
    await mockCache.put(
      new Request(handler._tagUrl('A'), { method: 'GET' }),
      new Response(JSON.stringify({ expired: baseTime }), { status: 200 })
    )
    // Store entry newer than the older L2 marker.
    await handler.set(
      'entry-mid',
      { kind: 'FETCH', data: { headers: {}, body: 'mid-secret', url: 'entry-mid' }, revalidate: 3600 },
      { tags: ['A'], revalidate: 3600, timestamp: baseTime + 1000 }
    )
    expect((await handler.get('entry-mid'))?.value?.data?.body).toBe('mid-secret')

    // Now L2 writes and deletes fail during hard invalidation; revalidateTag must
    // reject because cross-handler invalidation is unconfirmed, while still
    // preserving the newer local marker across resetRequestCache.
    allowPut = false
    await expect(handler.revalidateTag('A', { expire: 0 })).rejects.toMatchObject({
      code: 'CACHE_INVALIDATION_UNCONFIRMED',
    })
    handler.resetRequestCache()
    expect(await handler.get('entry-mid')).toBeNull()
  })

  it('enforces maxTagCacheEntries for oversized single batches and never evicts active markers for empty lookups', async () => {
    const mockCache = createMockWorkersCache()
    const handler = new WorkersCacheApiHandler({
      cache: mockCache,
      maxTagCacheEntries: 3,
      tagCacheTtlMs: 60_000,
    })

    const now = Date.now()
    await handler.set(
      'batch-entry',
      { kind: 'FETCH', data: { headers: {}, body: 'batch-secret', url: 'batch-entry' }, revalidate: 3600 },
      { tags: ['t1'], revalidate: 3600, timestamp: now - 1000 }
    )

    // Oversized single revalidateTag batch exceeds maxTagCacheEntries (5 > 3).
    await handler.revalidateTag(['t1', 't2', 't3', 't4', 't5'], { expire: 0 })
    expect(handler._tagCache.size).toBeLessThanOrEqual(3)
    expect(await handler.get('batch-entry')).toBeNull()

    // Oversized read batch with empty L2 lookups must not exceed maxTagCacheEntries
    // or displace the 3 active markers currently in _tagCache.
    const retainedBefore = [...handler._tagCache.keys()]
    await handler.set(
      'many-tags-fresh',
      { kind: 'FETCH', data: { headers: {}, body: 'ok', url: 'many-tags-fresh' }, revalidate: 3600 },
      { tags: ['u1', 'u2', 'u3', 'u4', 'u5'], revalidate: 3600, timestamp: Date.now() + 1000 }
    )
    const hit = await handler.get('many-tags-fresh')
    expect(hit?.value?.data?.body).toBe('ok')
    expect(handler._tagCache.size).toBeLessThanOrEqual(3)
    expect([...handler._tagCache.keys()]).toEqual(retainedBefore)
  })

  it('fails closed across a second handler in the same PoP when a marker write fails without an L1 copy', async () => {
    const mockCache = createMockWorkersCache()
    const writer = new WorkersCacheApiHandler({ cache: mockCache })
    const warmReader = new WorkersCacheApiHandler({ cache: mockCache })
    const now = Date.now()

    await writer.set(
      'l2-entry-a',
      { kind: 'FETCH', data: { headers: {}, body: 'secret-l2', url: 'l2-entry-a' }, revalidate: 3600 },
      { tags: ['A'], revalidate: 3600, timestamp: now - 1000 }
    )
    await writer.set(
      'l2-soft-entry',
      { kind: 'FETCH', data: { headers: {}, body: 'soft-secret', url: 'l2-soft-entry' }, revalidate: 3600 },
      { revalidate: 3600, timestamp: now - 1000 }
    )
    await writer.set(
      'l2-warm-entry',
      { kind: 'FETCH', data: { headers: {}, body: 'warm-secret', url: 'l2-warm-entry' }, revalidate: 3600 },
      { tags: ['A'], revalidate: 3600, timestamp: now - 1000 }
    )

    // Warm reader caches l2-warm-entry in its own L1 before the invalidation happens.
    expect((await warmReader.get('l2-warm-entry'))?.value?.data?.body).toBe('warm-secret')

    // Invalidating handler has no L1 copy and encounters a Cache API put failure.
    const failingWriteCache = {
      match: mockCache.match,
      put: jest.fn(async () => {
        throw new Error('cache put failed')
      }),
      delete: mockCache.delete,
    }
    const invalidator = new WorkersCacheApiHandler({
      cache: failingWriteCache,
      maxMemoryCacheSize: 0,
    })
    await invalidator.revalidateTag('A', { expire: 0 })

    // A completely separate cold handler in the same PoP must fail closed on both
    // explicit-tag entries and softTags entries.
    const coldReader = new WorkersCacheApiHandler({ cache: mockCache })
    expect(await coldReader.get('l2-entry-a')).toBeNull()
    expect(await coldReader.get('l2-soft-entry', { softTags: ['A'] })).toBeNull()

    // Both the previously-warmed second handler and the original writer must also fail closed.
    expect(await warmReader.get('l2-warm-entry')).toBeNull()
    expect(await writer.get('l2-entry-a')).toBeNull()
  })

  it('keeps pre-failure L2 entries revoked after silent-drop writes recover and establish a new epoch', async () => {
    const mockCache = createMockWorkersCache()
    const writer = new WorkersCacheApiHandler({ cache: mockCache })
    const now = Date.now()

    await writer.set(
      'revoked-unseen',
      { kind: 'FETCH', data: { headers: {}, body: 'old-secret', url: 'revoked-unseen' }, revalidate: 3600 },
      { tags: ['A'], revalidate: 3600, timestamp: now - 1000 }
    )

    // Simulate a Cache API whose put resolves silently without persisting the marker.
    const silentDropWriteCache = {
      match: mockCache.match,
      put: jest.fn(async () => undefined),
      delete: mockCache.delete,
    }
    const invalidator = new WorkersCacheApiHandler({
      cache: silentDropWriteCache,
      maxMemoryCacheSize: 0,
    })
    await invalidator.revalidateTag('A', { expire: 0 })

    // Cache writes recover and a new write establishes a fresh L2 epoch.
    await writer.set(
      'fresh-after-recovery',
      { kind: 'FETCH', data: { headers: {}, body: 'fresh-body', url: 'fresh-after-recovery' }, revalidate: 3600 },
      { tags: ['A'], revalidate: 3600, timestamp: Date.now() + 1000 }
    )

    const reader = new WorkersCacheApiHandler({ cache: mockCache })
    // The pre-failure entry was never read during the outage, yet still fails closed.
    expect(await reader.get('revoked-unseen')).toBeNull()
    // Fresh entries written under the new epoch remain readable.
    const freshHit = await reader.get('fresh-after-recovery')
    expect(freshHit?.value?.data?.body).toBe('fresh-body')
    expect(freshHit?.cacheState).toBeUndefined()
  })

  it('keeps unrelated tags cached in L2 when revalidateTag marker writes succeed normally', async () => {
    const mockCache = createMockWorkersCache()
    const writer = new WorkersCacheApiHandler({ cache: mockCache })
    const now = Date.now()

    await writer.set(
      'entry-a',
      { kind: 'FETCH', data: { headers: {}, body: 'a-body', url: 'entry-a' }, revalidate: 3600 },
      { tags: ['A'], revalidate: 3600, timestamp: now - 1000 }
    )
    await writer.set(
      'entry-b',
      { kind: 'FETCH', data: { headers: {}, body: 'b-body', url: 'entry-b' }, revalidate: 3600 },
      { tags: ['B'], revalidate: 3600, timestamp: now - 1000 }
    )

    const invalidator = new WorkersCacheApiHandler({ cache: mockCache, maxMemoryCacheSize: 0 })
    await invalidator.revalidateTag('A', { expire: 0 })

    const reader = new WorkersCacheApiHandler({ cache: mockCache })
    expect(await reader.get('entry-a')).toBeNull()
    expect((await reader.get('entry-b'))?.value?.data?.body).toBe('b-body')
  })

  it('serves an untagged cache-aside write immediately after a cold miss on the same handler', async () => {
    const mockCache = createMockWorkersCache()
    const handler = new WorkersCacheApiHandler({ cache: mockCache })

    expect(await handler.get('untagged-key')).toBeNull()
    await handler.set(
      'untagged-key',
      { kind: 'FETCH', data: { headers: {}, body: 'fresh', url: 'untagged-key' }, revalidate: 3600 },
      { revalidate: 3600 }
    )

    const hit = await handler.get('untagged-key')
    expect(hit?.value?.data?.body).toBe('fresh')
    expect(mockCache.store.has(handler._entryUrl('untagged-key'))).toBe(true)
  })

  it('detects silent-drop stale invalidation over an older hard-expiry marker and fails closed across handlers', async () => {
    const mockCache = createMockWorkersCache()
    const writer = new WorkersCacheApiHandler({ cache: mockCache })
    const baseTime = Date.now() - 10_000

    // Older hard expiry marker already exists in L2.
    await mockCache.put(
      new Request(writer._tagUrl('A'), { method: 'GET' }),
      new Response(JSON.stringify({ expired: baseTime }), { status: 200 })
    )
    // Entry written after the old hard expiry is currently fresh.
    await writer.set(
      'post-expiry-entry',
      { kind: 'FETCH', data: { headers: {}, body: 'v2', url: 'post-expiry-entry' }, revalidate: 3600 },
      { tags: ['A'], revalidate: 3600, timestamp: baseTime + 2000 }
    )

    // Stale invalidation silently drops the L2 tag write, leaving only the older { expired: baseTime }.
    const silentDropWriteCache = {
      match: mockCache.match,
      put: jest.fn(async () => undefined),
      delete: mockCache.delete,
    }
    const invalidator = new WorkersCacheApiHandler({
      cache: silentDropWriteCache,
      maxMemoryCacheSize: 0,
    })
    await invalidator.revalidateTag('A', {})

    const reader = new WorkersCacheApiHandler({ cache: mockCache })
    expect(await reader.get('post-expiry-entry')).toBeNull()
  })

  it('falls back to rotating the L2 epoch sentinel if deleting the epoch fails', async () => {
    const mockCache = createMockWorkersCache()
    const writer = new WorkersCacheApiHandler({ cache: mockCache })
    const now = Date.now()

    await writer.set(
      'rotate-entry',
      { kind: 'FETCH', data: { headers: {}, body: 'secret', url: 'rotate-entry' }, revalidate: 3600 },
      { tags: ['A'], revalidate: 3600, timestamp: now - 1000 }
    )
    const originalEpochRaw = mockCache.store.get(writer._epochUrl())?.body

    // Tag marker writes and cache.delete fail, while overwriting the epoch sentinel succeeds.
    const partialFailureCache = {
      match: mockCache.match,
      put: jest.fn(async (req, res) => {
        if (req.url.includes('/tag/')) {
          throw new Error('tag put failed')
        }
        return mockCache.put(req, res)
      }),
      delete: jest.fn(async () => {
        throw new Error('delete failed')
      }),
    }
    const invalidator = new WorkersCacheApiHandler({
      cache: partialFailureCache,
      maxMemoryCacheSize: 0,
    })
    await invalidator.revalidateTag('A', { expire: 0 })

    expect(mockCache.store.get(writer._epochUrl())?.body).not.toBe(originalEpochRaw)
    const reader = new WorkersCacheApiHandler({ cache: mockCache })
    expect(await reader.get('rotate-entry')).toBeNull()
  })

  it('rejects revalidateTag when marker write, epoch deletion, and epoch rotation all fail', async () => {
    const mockCache = createMockWorkersCache()
    const writer = new WorkersCacheApiHandler({ cache: mockCache })
    const now = Date.now()

    await writer.set(
      'unconfirmed-entry',
      { kind: 'FETCH', data: { headers: {}, body: 'secret', url: 'unconfirmed-entry' }, revalidate: 3600 },
      { tags: ['A'], revalidate: 3600, timestamp: now - 1000 }
    )

    // Case 1: put and delete both throw while L2 still retains the old epoch and entry.
    const throwingMutationCache = {
      match: mockCache.match,
      put: jest.fn(async () => {
        throw new Error('put failed')
      }),
      delete: jest.fn(async () => {
        throw new Error('delete failed')
      }),
    }
    const throwingInvalidator = new WorkersCacheApiHandler({
      cache: throwingMutationCache,
    })
    expect((await throwingInvalidator.get('unconfirmed-entry'))?.value?.data?.body).toBe('secret')

    await expect(throwingInvalidator.revalidateTag('A', { expire: 0 })).rejects.toMatchObject({
      code: 'CACHE_INVALIDATION_UNCONFIRMED',
    })
    // The invalidating handler itself still purges local state and fails closed.
    expect(await throwingInvalidator.get('unconfirmed-entry')).toBeNull()

    // Case 2: put silently drops writes and delete silently refuses while L2 retains the old epoch.
    const silentNoopMutationCache = {
      match: mockCache.match,
      put: jest.fn(async () => undefined),
      delete: jest.fn(async () => false),
    }
    const silentInvalidator = new WorkersCacheApiHandler({
      cache: silentNoopMutationCache,
      maxMemoryCacheSize: 0,
    })
    await expect(silentInvalidator.revalidateTag('A', { expire: 0 })).rejects.toMatchObject({
      code: 'CACHE_INVALIDATION_UNCONFIRMED',
    })
  })

  it('immediately invalidates a warmed handler using default options on tag write and epoch deletion', async () => {
    const mockCache = createMockWorkersCache()
    const writer = new WorkersCacheApiHandler({ cache: mockCache })
    const warmReader = new WorkersCacheApiHandler({ cache: mockCache })
    const explicitTtlWarmReader = new WorkersCacheApiHandler({
      cache: mockCache,
      tagCacheTtlMs: 5000,
    })
    const now = Date.now()

    await writer.set(
      'warm-tag-entry',
      { kind: 'FETCH', data: { headers: {}, body: 'secret-tag', url: 'warm-tag-entry' }, revalidate: 3600 },
      { tags: ['T1'], revalidate: 3600, timestamp: now - 1000 }
    )
    await writer.set(
      'warm-epoch-entry',
      { kind: 'FETCH', data: { headers: {}, body: 'secret-epoch', url: 'warm-epoch-entry' }, revalidate: 3600 },
      { tags: ['T2'], revalidate: 3600, timestamp: now - 1000 }
    )

    // Warm L1 copies on both the default-options handler and an explicit-TTL handler.
    expect((await warmReader.get('warm-tag-entry'))?.value?.data?.body).toBe('secret-tag')
    expect((await warmReader.get('warm-epoch-entry'))?.value?.data?.body).toBe('secret-epoch')
    expect((await explicitTtlWarmReader.get('warm-epoch-entry'))?.value?.data?.body).toBe('secret-epoch')

    // Normal tag marker write from another handler invalidates the default-options warmed handler immediately.
    const normalInvalidator = new WorkersCacheApiHandler({ cache: mockCache, maxMemoryCacheSize: 0 })
    await normalInvalidator.revalidateTag('T1', { expire: 0 })
    expect(await warmReader.get('warm-tag-entry')).toBeNull()
    // Unrelated entry stays warm.
    expect((await warmReader.get('warm-epoch-entry'))?.value?.data?.body).toBe('secret-epoch')

    // Failed tag marker write falling back to epoch deletion immediately invalidates
    // both the default-options warmed handler and an explicit-TTL warmed handler.
    const failingWriteCache = {
      match: mockCache.match,
      put: jest.fn(async () => {
        throw new Error('tag put failed')
      }),
      delete: mockCache.delete,
    }
    const fallbackInvalidator = new WorkersCacheApiHandler({
      cache: failingWriteCache,
      maxMemoryCacheSize: 0,
    })
    await fallbackInvalidator.revalidateTag('T2', { expire: 0 })

    expect(await warmReader.get('warm-epoch-entry')).toBeNull()
    expect(await explicitTtlWarmReader.get('warm-epoch-entry')).toBeNull()
  })

  it('never serves unanchored L1-only entries across two handlers sharing a no-op Cache API', async () => {
    const noopCache = {
      match: jest.fn(async () => undefined),
      put: jest.fn(async () => undefined),
      delete: jest.fn(async () => false),
    }
    const handlerA = new WorkersCacheApiHandler({ cache: noopCache })
    const handlerB = new WorkersCacheApiHandler({ cache: noopCache })
    const now = Date.now()

    // Handler A attempts to cache an entry against a no-op Cache API (e.g. workers.dev).
    await handlerA.set(
      'noop-entry',
      { kind: 'FETCH', data: { headers: {}, body: 'secret-noop', url: 'noop-entry' }, revalidate: 3600 },
      { tags: ['shared-prompt:1'], revalidate: 3600, timestamp: now - 1000 }
    )
    expect(handlerA._memoryStore.size).toBe(0)
    expect(await handlerA.get('noop-entry')).toBeNull()

    // Handler B invalidates the tag; because a no-op Cache API never confirms
    // tag persistence, epoch deletion, or epoch rotation, revalidateTag rejects
    // and no handler can retain or serve unanchored L1-only entries.
    await expect(handlerB.revalidateTag('shared-prompt:1', { expire: 0 })).rejects.toMatchObject({
      code: 'CACHE_INVALIDATION_UNCONFIRMED',
    })
    expect(await handlerA.get('noop-entry')).toBeNull()
    expect(await handlerA.get('noop-entry', { softTags: ['shared-prompt:1'] })).toBeNull()

    // Stale-mode invalidation against a no-op Cache API also rejects and leaves nothing servable.
    await expect(handlerB.revalidateTag('shared-prompt:1', { expire: 86400 })).rejects.toMatchObject({
      code: 'CACHE_INVALIDATION_UNCONFIRMED',
    })
    expect(await handlerA.get('noop-entry')).toBeNull()

    // Defense in depth: an unanchored L1 entry (l2Epoch: null) is never served when L2 exists.
    handlerA._setMemoryEntry('unanchored-entry', {
      value: { kind: 'FETCH', data: { headers: {}, body: 'stale-l1', url: 'unanchored-entry' }, revalidate: 3600 },
      tags: ['shared-prompt:1'],
      lastModified: now - 1000,
      revalidateAt: now + 3600_000,
      expireAt: null,
      l2Epoch: null,
    })
    expect(await handlerA.get('unanchored-entry')).toBeNull()
    expect(handlerA._memoryStore.has('unanchored-entry')).toBe(false)
  })

  it('rejects unconfirmed invalidation when a working L2 Cache API degrades into a silent no-op and verifies recovery with a separate reader', async () => {
    const mockCache = createMockWorkersCache()
    let silentNoop = false
    const degradingCache = {
      match: jest.fn(async (req) => (silentNoop ? undefined : mockCache.match(req))),
      put: jest.fn(async (req, res) => (silentNoop ? undefined : mockCache.put(req, res))),
      delete: jest.fn(async (req) => (silentNoop ? false : mockCache.delete(req))),
    }
    const handlerA = new WorkersCacheApiHandler({ cache: degradingCache })
    const handlerB = new WorkersCacheApiHandler({ cache: degradingCache })
    const now = Date.now()

    await handlerA.set(
      'degraded-entry',
      { kind: 'FETCH', data: { headers: {}, body: 'warm-secret', url: 'degraded-entry' }, revalidate: 3600 },
      { tags: ['shared-prompt:2'], revalidate: 3600, timestamp: now - 1000 }
    )
    expect((await handlerA.get('degraded-entry'))?.value?.data?.body).toBe('warm-secret')

    // Cache API begins silently dropping writes, refusing deletes, and returning misses.
    // Invalidation must not report success without confirmed deletion or rotation.
    silentNoop = true
    await expect(handlerB.revalidateTag('shared-prompt:2', { expire: 0 })).rejects.toMatchObject({
      code: 'CACHE_INVALIDATION_UNCONFIRMED',
    })
    expect(await handlerA.get('degraded-entry')).toBeNull()
    expect(handlerA._memoryStore.has('degraded-entry')).toBe(false)

    // Restore the Cache API after the rejected invalidation. Because the outage prevented
    // mutating L2, the old epoch and entry remain in the underlying store until a confirmed
    // invalidation runs, which a separate reader would otherwise still observe.
    silentNoop = false
    const separateReader = new WorkersCacheApiHandler({ cache: degradingCache })
    expect((await separateReader.get('degraded-entry'))?.value?.data?.body).toBe('warm-secret')

    // Retrying invalidation after recovery confirms L2 persistence and invalidates both
    // the warmed separate reader and a brand-new cold reader.
    await expect(handlerB.revalidateTag('shared-prompt:2', { expire: 0 })).resolves.toBeUndefined()
    expect(await separateReader.get('degraded-entry')).toBeNull()
    const postRecoveryReader = new WorkersCacheApiHandler({ cache: degradingCache })
    expect(await postRecoveryReader.get('degraded-entry')).toBeNull()
  })

  it('confirms epoch invalidation when delete succeeds and a concurrent writer creates a fresh epoch before re-read', async () => {
    const mockCache = createMockWorkersCache()
    const writer = new WorkersCacheApiHandler({ cache: mockCache })
    const now = Date.now()

    await writer.set(
      'concurrent-entry',
      { kind: 'FETCH', data: { headers: {}, body: 'old-secret', url: 'concurrent-entry' }, revalidate: 3600 },
      { tags: ['A'], revalidate: 3600, timestamp: now - 1000 }
    )
    const epochUrl = writer._epochUrl()
    const concurrentCache = {
      match: mockCache.match,
      put: jest.fn(async () => {
        throw new Error('put failed')
      }),
      delete: jest.fn(async (req) => {
        const deleted = await mockCache.delete(req)
        if (deleted && req.url === epochUrl) {
          await mockCache.put(
            new Request(epochUrl, { method: 'GET' }),
            new Response(JSON.stringify({ epoch: 'concurrent-next-epoch' }), { status: 200 })
          )
        }
        return deleted
      }),
    }
    const invalidator = new WorkersCacheApiHandler({ cache: concurrentCache, maxMemoryCacheSize: 0 })
    await expect(invalidator.revalidateTag('A', { expire: 0 })).resolves.toBeUndefined()

    const reader = new WorkersCacheApiHandler({ cache: mockCache })
    expect(await reader.get('concurrent-entry')).toBeNull()
  })

  it('confirms epoch rotation on a cold L2 cache when tag puts fail but epoch write succeeds', async () => {
    const mockCache = createMockWorkersCache()
    const selectiveTagFailCache = {
      match: mockCache.match,
      put: jest.fn(async (req, res) => {
        if (req.url.includes('/tag/')) {
          throw new Error('tag put failed')
        }
        return mockCache.put(req, res)
      }),
      delete: mockCache.delete,
    }
    const invalidator = new WorkersCacheApiHandler({
      cache: selectiveTagFailCache,
      maxMemoryCacheSize: 0,
    })
    // Cold cache has no epoch yet (delete returns false), so fallback must rotate
    // to a verified fresh epoch rather than trusting the miss.
    await expect(invalidator.revalidateTag('A', { expire: 0 })).resolves.toBeUndefined()
    expect(mockCache.store.has(invalidator._epochUrl())).toBe(true)
  })
})
