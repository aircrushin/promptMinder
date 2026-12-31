const CACHE_ORIGIN = 'https://prompt-minder-public-read.internal'
const MAX_MEMORY_ENTRIES = 256
const memoryEntries = new Map()
const memoryEpochs = new Map()

function getWorkersCache() {
  try {
    return globalThis.caches?.default ?? null
  } catch {
    return null
  }
}

function cacheEnabled() {
  return Boolean(getWorkersCache())
}

function epochUrl(tag) {
  return `${CACHE_ORIGIN}/epoch/${encodeURIComponent(tag)}`
}

function entryUrl(cacheKey) {
  return `${CACHE_ORIGIN}/entry/${encodeURIComponent(cacheKey)}`
}

function remember(map, key, value) {
  if (map.has(key)) map.delete(key)
  map.set(key, value)
  while (map.size > MAX_MEMORY_ENTRIES) {
    const oldest = map.keys().next().value
    map.delete(oldest)
  }
}

async function readEpoch(tag) {
  if (memoryEpochs.has(tag)) return memoryEpochs.get(tag)

  const cache = getWorkersCache()
  if (cache) {
    try {
      const response = await cache.match(epochUrl(tag))
      if (response) {
        const epoch = Number.parseInt(await response.text(), 10)
        const normalized = Number.isSafeInteger(epoch) && epoch >= 0 ? epoch : 0
        memoryEpochs.set(tag, normalized)
        return normalized
      }
    } catch {
      // Fall through to the default epoch when Cache API reads fail.
    }
  }

  memoryEpochs.set(tag, 0)
  return 0
}

async function writeEpoch(tag, epoch) {
  memoryEpochs.set(tag, epoch)
  const cache = getWorkersCache()
  if (!cache) return

  try {
    await cache.put(
      epochUrl(tag),
      new Response(String(epoch), {
        headers: { 'Cache-Control': 'public, max-age=31536000' },
      })
    )
  } catch {
    // Keep the in-memory epoch even if the PoP cache write fails.
  }
}

async function buildCacheKey(key, tags) {
  const epochs = await Promise.all(tags.map(async (tag) => `${tag}=${await readEpoch(tag)}`))
  return `${key}::${epochs.join('&')}`
}

async function readCachedEntry(cacheKey) {
  const memoryHit = memoryEntries.get(cacheKey)
  if (memoryHit) return memoryHit

  const cache = getWorkersCache()
  if (!cache) return null

  try {
    const response = await cache.match(entryUrl(cacheKey))
    if (!response) return null
    const entry = await response.json()
    if (!entry || typeof entry !== 'object' || !('value' in entry)) return null
    remember(memoryEntries, cacheKey, entry)
    return entry
  } catch {
    return null
  }
}

async function writeCachedEntry(cacheKey, entry, maxAgeSeconds) {
  remember(memoryEntries, cacheKey, entry)
  const cache = getWorkersCache()
  if (!cache) return

  try {
    await cache.put(
      entryUrl(cacheKey),
      new Response(JSON.stringify(entry), {
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': `public, max-age=${Math.max(60, maxAgeSeconds)}`,
        },
      })
    )
  } catch {
    // Memory cache still serves this isolate if the PoP write fails.
  }
}

export function resetPublicReadCacheForTests() {
  memoryEntries.clear()
  memoryEpochs.clear()
}

export async function invalidatePublicReadTag(tag) {
  if (!tag || !cacheEnabled()) return

  const nextEpoch = (await readEpoch(tag)) + 1
  for (const [cacheKey, entry] of memoryEntries) {
    if (Array.isArray(entry?.tags) && entry.tags.includes(tag)) {
      memoryEntries.delete(cacheKey)
    }
  }
  await writeEpoch(tag, nextEpoch)
}

export async function withPublicReadCache({
  key,
  tags = [],
  ttlSeconds,
  staleSeconds = 0,
  load,
}) {
  if (!cacheEnabled() || typeof load !== 'function') {
    return load()
  }

  const normalizedTags = tags.filter(Boolean)
  const cacheKey = await buildCacheKey(key, normalizedTags)
  const now = Date.now()
  const cached = await readCachedEntry(cacheKey)

  if (cached && cached.expiresAt > now) {
    return cached.value
  }

  try {
    const value = await load()
    const ttlMs = Math.max(1, ttlSeconds) * 1000
    const staleMs = Math.max(0, staleSeconds) * 1000
    await writeCachedEntry(
      cacheKey,
      {
        value,
        tags: normalizedTags,
        expiresAt: now + ttlMs,
        staleUntil: now + ttlMs + staleMs,
      },
      ttlSeconds + staleSeconds
    )
    return value
  } catch (error) {
    if (cached && cached.staleUntil > now) {
      return cached.value
    }
    throw error
  }
}
