import { clerkClient } from '@clerk/nextjs/server'

const DEFAULT_TTL_MS = 5 * 60 * 1000
const MAX_CACHE_ENTRIES = 2000

const userCache = new Map()
const inFlightByUserId = new Map()

function extractPrimaryEmail(user) {
  if (!user) return null
  if (user.primaryEmailAddress?.emailAddress) {
    return user.primaryEmailAddress.emailAddress
  }
  if (Array.isArray(user.emailAddresses) && user.emailAddresses.length > 0) {
    const primary = user.primaryEmailAddressId
      ? user.emailAddresses.find((e) => e.id === user.primaryEmailAddressId)
      : null
    return primary?.emailAddress || user.emailAddresses[0]?.emailAddress || null
  }
  return null
}

function normalizeClerkUser(user) {
  if (!user?.id) return null
  const email = extractPrimaryEmail(user)
  return {
    id: user.id,
    fullName: user.fullName ?? null,
    firstName: user.firstName ?? null,
    lastName: user.lastName ?? null,
    username: user.username ?? null,
    imageUrl: user.imageUrl ?? null,
    email,
    displayName: user.fullName || user.username || email || user.id,
  }
}

function getCachedProfile(userId, now) {
  const entry = userCache.get(userId)
  if (!entry) return undefined
  if (entry.expiresAt <= now) {
    userCache.delete(userId)
    return undefined
  }
  // Refresh LRU order
  userCache.delete(userId)
  userCache.set(userId, entry)
  return entry.value
}

function setCachedProfile(userId, value, ttlMs = DEFAULT_TTL_MS) {
  if (!userId) return
  if (userCache.has(userId)) {
    userCache.delete(userId)
  } else if (userCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = userCache.keys().next().value
    if (oldestKey !== undefined) {
      userCache.delete(oldestKey)
    }
  }
  userCache.set(userId, {
    value,
    expiresAt: Date.now() + ttlMs,
  })
}

async function resolveClerkClient() {
  if (typeof clerkClient === 'function') {
    return clerkClient()
  }
  return clerkClient
}

export function clearClerkUserCache() {
  userCache.clear()
  inFlightByUserId.clear()
}

/**
 * Batch-fetch normalized Clerk user profiles with bounded TTL caching and
 * in-flight request deduplication.
 *
 * @param {string[]} userIds
 * @param {{ ttlMs?: number, fallbackSingleFetch?: boolean }} [options]
 * @returns {Promise<Map<string, object>>}
 */
export async function getClerkUsersMap(userIds, options = {}) {
  const { ttlMs = DEFAULT_TTL_MS, fallbackSingleFetch = false } = options
  const uniqueIds = Array.from(new Set((userIds || []).filter(Boolean)))
  const resultMap = new Map()

  if (uniqueIds.length === 0) {
    return resultMap
  }

  const now = Date.now()
  const pendingPromises = []
  const missingIds = []

  for (const id of uniqueIds) {
    const cached = getCachedProfile(id, now)
    if (cached !== undefined) {
      if (cached !== null) {
        resultMap.set(id, cached)
      }
      continue
    }

    const inFlight = inFlightByUserId.get(id)
    if (inFlight) {
      pendingPromises.push(
        inFlight.then((profile) => {
          if (profile) resultMap.set(id, profile)
        })
      )
      continue
    }

    missingIds.push(id)
  }

  if (missingIds.length > 0) {
    const resolvers = new Map()
    for (const id of missingIds) {
      let resolveFn
      const promise = new Promise((resolve) => {
        resolveFn = resolve
      })
      resolvers.set(id, resolveFn)
      inFlightByUserId.set(id, promise)
    }

    const fetchPromise = (async () => {
      const fetchedMap = new Map()
      try {
        const clerk = await resolveClerkClient()
        if (clerk?.users) {
          try {
            const response = await clerk.users.getUserList({
              userId: missingIds,
              limit: missingIds.length,
            })
            const list = Array.isArray(response?.data)
              ? response.data
              : Array.isArray(response)
                ? response
                : []

            for (const user of list) {
              const normalized = normalizeClerkUser(user)
              if (normalized) {
                fetchedMap.set(normalized.id, normalized)
              }
            }

            if (fallbackSingleFetch && fetchedMap.size < missingIds.length && typeof clerk.users.getUser === 'function') {
              const remainingIds = missingIds.filter((id) => !fetchedMap.has(id))
              await Promise.all(
                remainingIds.map(async (id) => {
                  try {
                    const user = await clerk.users.getUser(id)
                    const normalized = normalizeClerkUser(user)
                    if (normalized) {
                      fetchedMap.set(id, normalized)
                    }
                  } catch {
                    // Ignore single user fetch failure
                  }
                })
              )
            }
          } catch (batchError) {
            if (fallbackSingleFetch && typeof clerk.users.getUser === 'function') {
              await Promise.all(
                missingIds.map(async (id) => {
                  try {
                    const user = await clerk.users.getUser(id)
                    const normalized = normalizeClerkUser(user)
                    if (normalized) {
                      fetchedMap.set(id, normalized)
                    }
                  } catch {
                    // Ignore single user fetch failure
                  }
                })
              )
            } else {
              console.warn('Failed to fetch Clerk user profiles:', batchError)
            }
          }
        }
      } catch (error) {
        console.warn('Failed to initialize Clerk client:', error)
      } finally {
        for (const id of missingIds) {
          const profile = fetchedMap.get(id) || null
          if (profile) {
            setCachedProfile(id, profile, ttlMs)
            resultMap.set(id, profile)
          }
          inFlightByUserId.delete(id)
          resolvers.get(id)?.(profile)
        }
      }
    })()

    pendingPromises.push(fetchPromise)
  }

  if (pendingPromises.length > 0) {
    await Promise.all(pendingPromises)
  }

  return resultMap
}
