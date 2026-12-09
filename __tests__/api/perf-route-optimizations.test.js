/** @jest-environment node */

import { NextRequest } from 'next/server'
import { GET as getPrompts } from '@/app/api/prompts/route.js'
import { GET as getFavorites, POST as addFavorite } from '@/app/api/favorites/route.js'
import { PATCH as patchTag } from '@/app/api/tags/route.js'
import { requireUserId, clearCliTokenTouchCache } from '@/lib/auth.js'
import { clearClerkUserCache } from '@/lib/clerk-users.js'
import { db } from '@/lib/db.js'
import { clerkClient } from '@clerk/nextjs/server'
import { authenticateCliToken } from '@/lib/cli-token-auth.js'

jest.mock('@clerk/nextjs/server', () => ({
  auth: jest.fn(),
  clerkClient: jest.fn(),
}))

jest.mock('@/lib/cli-token-auth.js', () => ({
  extractBearerToken: jest.fn((req) => {
    const h = req?.headers?.get?.('authorization')
    return h?.startsWith('Bearer ') ? h.slice(7) : null
  }),
  authenticateCliToken: jest.fn(),
}))

jest.mock('@/lib/db.js', () => ({
  db: {
    select: jest.fn(),
    insert: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  },
}))

jest.mock('@/lib/public-catalog.js', () => ({
  listPublicTagsCached: jest.fn().mockResolvedValue([]),
}))

function makeQueryChain(result) {
  const chain = {
    from: jest.fn(() => chain),
    innerJoin: jest.fn(() => chain),
    where: jest.fn(() => chain),
    orderBy: jest.fn(() => chain),
    limit: jest.fn(() => chain),
    offset: jest.fn(() => chain),
    set: jest.fn(() => chain),
    values: jest.fn(() => chain),
    returning: jest.fn(() => chain),
    groupBy: jest.fn(() => chain),
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
    catch: (reject) => Promise.resolve(result).catch(reject),
  }
  return chain
}

describe('Backend API performance optimizations', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    clearClerkUserCache()
    clearCliTokenTouchCache()
  })

  it('/api/prompts hydrates is_favorited inline and caches Clerk creator lookups across requests', async () => {
    const { auth } = require('@clerk/nextjs/server')
    auth.mockResolvedValue({ userId: 'user_1' })

    const getUserList = jest.fn().mockResolvedValue({
      data: [
        {
          id: 'user_1',
          fullName: 'Alice',
          firstName: 'Alice',
          lastName: 'Lee',
          username: 'alice',
          imageUrl: 'https://example.com/a.png',
          primaryEmailAddressId: 'e1',
          emailAddresses: [{ id: 'e1', emailAddress: 'alice@example.com' }],
        },
      ],
    })
    clerkClient.mockResolvedValue({ users: { getUserList } })

    const mockPrompts = [
      {
        id: 'p-1',
        title: 'Prompt One',
        content: 'Hello',
        createdBy: 'user_1',
        userId: 'user_1',
        lineageId: 'lin-1',
        hasSkillPackage: false,
      },
      {
        id: 'p-2',
        title: 'Prompt Two',
        content: 'World',
        createdBy: 'user_1',
        userId: 'user_1',
        lineageId: 'lin-2',
        hasSkillPackage: false,
      },
    ]

    for (let i = 0; i < 3; i += 1) {
      db.select
        .mockReturnValueOnce(makeQueryChain(mockPrompts))
        .mockReturnValueOnce(makeQueryChain([{ value: 2 }]))
        .mockReturnValueOnce(makeQueryChain([{ promptId: 'p-1' }]))

      const res = await getPrompts(new NextRequest('http://localhost/api/prompts?page=1&limit=20'))
      expect(res.status).toBe(200)
      const body = await res.json()
      expect(body.prompts[0].is_favorited).toBe(true)
      expect(body.prompts[1].is_favorited).toBe(false)
      expect(body.prompts[0].creator.fullName).toBe('Alice')
    }

    // 3 GET /api/prompts requests -> only 1 Clerk API call thanks to TTL cache
    expect(getUserList).toHaveBeenCalledTimes(1)
  })

  it('/api/favorites loads prompt summaries in a single join without a second prompts round-trip', async () => {
    const { auth } = require('@clerk/nextjs/server')
    auth.mockResolvedValue({ userId: 'user_1' })
    clerkClient.mockResolvedValue({
      users: {
        getUserList: jest.fn().mockResolvedValue({ data: [] }),
      },
    })

    db.select
      .mockReturnValueOnce(
        makeQueryChain([
          {
            id: 'p-fav-1',
            title: 'Fav Prompt',
            content: 'Body',
            createdBy: 'user_1',
            hasSkillPackage: true,
          },
        ])
      )
      .mockReturnValueOnce(makeQueryChain([{ value: 1 }]))

    const res = await getFavorites(new NextRequest('http://localhost/api/favorites?page=1&limit=20'))
    expect(res.status).toBe(200)
    const body = await res.json()

    expect(body.prompts).toHaveLength(1)
    expect(body.prompts[0].has_skill_package).toBe(true)
    // Only 2 parallel SELECTs (join + count) instead of 3 sequential queries
    expect(db.select).toHaveBeenCalledTimes(2)
    // Confirm skillPackage column is excluded from SELECT projection
    const selectProjection = db.select.mock.calls[0][0]
    expect(selectProjection).toBeDefined()
    expect(selectProjection.skillPackage).toBeUndefined()
    expect(selectProjection.hasSkillPackage).toBeDefined()
  })

  it('/api/favorites POST checks prompt and favorite existence in parallel', async () => {
    const { auth } = require('@clerk/nextjs/server')
    auth.mockResolvedValue({ userId: 'user_1' })

    db.select
      .mockReturnValueOnce(makeQueryChain([{ id: 'p-1' }]))
      .mockReturnValueOnce(makeQueryChain([]))
    db.insert.mockReturnValueOnce(makeQueryChain(undefined))

    const req = new NextRequest('http://localhost/api/favorites', {
      method: 'POST',
      body: JSON.stringify({ promptId: 'p-1' }),
      headers: { 'Content-Type': 'application/json' },
    })
    const res = await addFavorite(req)
    expect(res.status).toBe(201)
    expect(db.select).toHaveBeenCalledTimes(2)
    expect(db.insert).toHaveBeenCalledTimes(1)
  })

  it('/api/tags PATCH batches prompt tag renames into 1 UPDATE instead of N sequential UPDATEs', async () => {
    const { auth } = require('@clerk/nextjs/server')
    auth.mockResolvedValue({ userId: 'user_1' })

    const fiftyPrompts = Array.from({ length: 50 }, (_, idx) => ({
      id: `p-${idx}`,
      tags: 'OldTag,Other',
    }))

    db.select
      .mockReturnValueOnce(makeQueryChain([{ id: 'tag-1', name: 'OldTag', userId: 'user_1', teamId: null }]))
      .mockReturnValueOnce(makeQueryChain(fiftyPrompts))

    db.update
      .mockReturnValueOnce(makeQueryChain([{ id: 'tag-1', name: 'NewTag', userId: 'user_1', teamId: null }]))
      .mockReturnValueOnce(makeQueryChain(undefined))

    const req = new NextRequest('http://localhost/api/tags?id=tag-1', {
      method: 'PATCH',
      body: JSON.stringify({ name: 'NewTag' }),
      headers: { 'Content-Type': 'application/json' },
    })

    const res = await patchTag(req)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.name).toBe('NewTag')
    // 1 update for tags table + 1 batched CASE WHEN update for all 50 prompts = 2 total (was 51)
    expect(db.update).toHaveBeenCalledTimes(2)
  })

  it('requireUserId throttles CLI token lastUsedAt updates and does not block on DB write', async () => {
    authenticateCliToken.mockResolvedValue({ id: 'tok-1', userId: 'user_cli' })
    let resolveWrite
    const slowWrite = new Promise((resolve) => {
      resolveWrite = resolve
    })
    db.update.mockReturnValue({
      set: jest.fn().mockReturnValue({
        where: jest.fn().mockReturnValue(slowWrite),
      }),
    })

    const req = new NextRequest('http://localhost/api/prompts', {
      headers: { authorization: 'Bearer pm_test_token' },
    })

    // Must resolve immediately even while DB write is still pending
    const uid1 = await requireUserId(req)
    expect(uid1).toBe('user_cli')
    expect(db.update).toHaveBeenCalledTimes(1)

    // Subsequent requests within throttle window trigger 0 additional DB writes
    const uid2 = await requireUserId(req)
    const uid3 = await requireUserId(req)
    expect(uid2).toBe('user_cli')
    expect(uid3).toBe('user_cli')
    expect(db.update).toHaveBeenCalledTimes(1)

    resolveWrite()
  })
})
