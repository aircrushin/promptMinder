import { auth, clerkClient } from '@clerk/nextjs/server'
import { ApiError } from './api-error.js'
import { db } from './db.js'
import { cliTokens } from '@/drizzle/schema/index.js'
import { eq } from 'drizzle-orm'
import { authenticateCliToken, extractBearerToken } from './cli-token-auth.js'

const LAST_USED_TOUCH_INTERVAL_MS = 5 * 60 * 1000
const MAX_TOUCHED_TOKENS = 2000
const lastTouchedByTokenId = new Map()

export function clearCliTokenTouchCache() {
  lastTouchedByTokenId.clear()
}

function touchCliTokenLastUsed(tokenId) {
  const now = Date.now()
  const lastTouched = lastTouchedByTokenId.get(tokenId)
  if (lastTouched !== undefined && now - lastTouched < LAST_USED_TOUCH_INTERVAL_MS) {
    return
  }
  if (lastTouchedByTokenId.size >= MAX_TOUCHED_TOKENS) {
    const oldestKey = lastTouchedByTokenId.keys().next().value
    if (oldestKey !== undefined) lastTouchedByTokenId.delete(oldestKey)
  }
  lastTouchedByTokenId.set(tokenId, now)

  // Update lastUsedAt asynchronously so CLI/API requests never block on a write round-trip
  Promise.resolve(
    db
      .update(cliTokens)
      .set({ lastUsedAt: new Date(now) })
      .where(eq(cliTokens.id, tokenId))
  ).catch(() => {
    lastTouchedByTokenId.delete(tokenId)
  })
}

export async function requireUserId(request) {
  const bearerToken = extractBearerToken(request)
  if (bearerToken) {
    const cliToken = await authenticateCliToken(db, bearerToken)

    if (!cliToken?.userId) {
      throw new ApiError(401, 'Authentication required')
    }

    touchCliTokenLastUsed(cliToken.id)

    return cliToken.userId
  }

  const { userId } = await auth()
  if (!userId) {
    throw new ApiError(401, 'Authentication required')
  }
  return userId
}


// Shared Clerk helpers used by the team-member routes.
export async function getClerkClient() {
  return typeof clerkClient === 'function' ? await clerkClient() : clerkClient;
}

export function unwrapClerkList(result) {
  return Array.isArray(result?.data) ? result.data : Array.isArray(result) ? result : [];
}
