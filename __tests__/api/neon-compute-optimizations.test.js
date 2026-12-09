/** @jest-environment node */

import { NextRequest } from 'next/server'
import { GET as getShare } from '@/app/api/share/[id]/route.js'
import { GET as getPublicPrompts } from '@/app/api/prompts/public/route.js'
import { GET as getPublicTags } from '@/app/api/public-tags/route.js'
import { GET as getContributionStats } from '@/app/api/contributions/stats/route.js'
import { listNotifications } from '@/lib/prompt-workflow.js'
import { db } from '@/lib/db.js'
import { auth } from '@clerk/nextjs/server'
import { requireAdmin } from '@/lib/admin-auth.js'

jest.mock('next/cache', () => ({
  unstable_cache: (fn) => fn,
  revalidateTag: jest.fn(),
}))

jest.mock('@clerk/nextjs/server', () => ({
  auth: jest.fn(),
}))

jest.mock('@/lib/admin-auth.js', () => ({
  requireAdmin: jest.fn(),
}))

jest.mock('@/lib/db.js', () => ({
  db: {
    select: jest.fn(),
    selectDistinct: jest.fn(),
  },
}))

function makeChain(result) {
  const chain = {
    from: jest.fn(() => chain),
    where: jest.fn(() => chain),
    groupBy: jest.fn(() => chain),
    orderBy: jest.fn(() => chain),
    limit: jest.fn(() => chain),
    offset: jest.fn(() => chain),
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  }
  return chain
}

describe('Neon compute optimization routes and queries', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    auth.mockResolvedValue({ userId: null })
    requireAdmin.mockReturnValue('admin@example.com')
  })

  it('/api/share/[id] short-circuits invalid UUIDs without hitting the database', async () => {
    const response = await getShare(new NextRequest('http://localhost/api/share/not-a-uuid'), {
      params: Promise.resolve({ id: 'not-a-uuid' }),
    })

    expect(response.status).toBe(404)
    expect(db.select).not.toHaveBeenCalled()
    expect(response.headers.get('cache-control')).toContain('s-maxage=60')
  })

  it('/api/share/[id] returns CDN Cache-Control headers for valid shared prompts', async () => {
    const promptId = '11111111-1111-4111-8111-111111111111'
    const lineageId = '22222222-2222-4222-8222-222222222222'
    db.select
      .mockReturnValueOnce(
        makeChain([
          {
            id: promptId,
            lineageId,
            title: 'Public Prompt',
            content: 'Hello',
            tags: 'a,b',
            isPublic: true,
            createdAt: new Date('2026-01-01T00:00:00.000Z'),
            updatedAt: new Date('2026-01-02T00:00:00.000Z'),
          },
        ])
      )
      .mockReturnValueOnce(
        makeChain([
          {
            id: promptId,
            version: '1.0',
            createdAt: new Date('2026-01-01T00:00:00.000Z'),
          },
        ])
      )

    const response = await getShare(new NextRequest(`http://localhost/api/share/${promptId}`), {
      params: Promise.resolve({ id: promptId }),
    })
    const data = await response.json()

    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('public, s-maxage=3600, stale-while-revalidate=86400')
    expect(data.title).toBe('Public Prompt')
    expect(data.versions).toHaveLength(1)
  })

  it('/api/prompts/public skips auth and sets CDN Cache-Control when includeUserLikes=false', async () => {
    db.select
      .mockReturnValueOnce(makeChain([{ value: 1 }]))
      .mockReturnValueOnce(
        makeChain([
          {
            id: '33333333-3333-4333-8333-333333333333',
            title: 'Prompt 1',
            roleCategory: 'Dev',
            content: 'Body',
            category: '通用',
            createdAt: new Date('2026-01-01T00:00:00.000Z'),
            likes: 5,
          },
        ])
      )
    db.selectDistinct.mockReturnValueOnce(makeChain([{ category: '通用' }]))

    const response = await getPublicPrompts(
      new NextRequest('http://localhost/api/prompts/public?lang=zh&includeUserLikes=false')
    )
    const data = await response.json()

    expect(response.status).toBe(200)
    expect(auth).not.toHaveBeenCalled()
    expect(response.headers.get('cache-control')).toBe('public, s-maxage=3600, stale-while-revalidate=86400')
    expect(data.prompts).toHaveLength(1)
    expect(data.categories).toEqual(['通用'])
  })

  it('/api/public-tags sets CDN Cache-Control headers', async () => {
    db.select.mockReturnValueOnce(
      makeChain([
        {
          id: '44444444-4444-4444-8444-444444444444',
          name: 'Writing',
          category: 'general',
          sortOrder: 1,
          isActive: true,
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
          updatedAt: new Date('2026-01-01T00:00:00.000Z'),
        },
      ])
    )

    const response = await getPublicTags(new NextRequest('http://localhost/api/public-tags'))
    const data = await response.json()

    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('public, s-maxage=3600, stale-while-revalidate=86400')
    expect(data).toHaveLength(1)
    expect(data[0].name).toBe('Writing')
  })

  it('/api/contributions/stats aggregates counts via SQL GROUP BY instead of full-table JS loops', async () => {
    const statusChain = makeChain([
      { status: 'pending', total: 3 },
      { status: 'approved', total: 7 },
    ])
    const dailyChain = makeChain([{ date: '2026-01-05', total: 2 }])
    const previewChain = makeChain([
      { id: 'c1', title: 'T1', roleCategory: 'Dev', createdAt: new Date('2026-01-05T00:00:00.000Z') },
    ])

    db.select
      .mockReturnValueOnce(statusChain)
      .mockReturnValueOnce(dailyChain)
      .mockReturnValueOnce(previewChain)

    const response = await getContributionStats(new NextRequest('http://localhost/api/contributions/stats'))
    const data = await response.json()

    expect(response.status).toBe(200)
    expect(statusChain.groupBy).toHaveBeenCalled()
    expect(dailyChain.groupBy).toHaveBeenCalled()
    expect(data.statusStats).toEqual({ pending: 3, approved: 7, rejected: 0, total: 10 })
    expect(data.dailyStats).toEqual({ '2026-01-05': 2 })
    expect(data.pendingPreview).toHaveLength(1)
  })

  it('listNotifications avoids duplicate unread count query when unreadOnly=true', async () => {
    const mockDb = {
      select: jest
        .fn()
        .mockReturnValueOnce(makeChain([{ id: 'n1', isRead: false, createdAt: new Date() }]))
        .mockReturnValueOnce(makeChain([{ value: 5 }])),
    }

    const result = await listNotifications(mockDb, { userId: 'user-1', unreadOnly: true, page: 1, limit: 10 })

    expect(mockDb.select).toHaveBeenCalledTimes(2)
    expect(result.unread_count).toBe(5)
    expect(result.pagination.total).toBe(5)
  })
})
