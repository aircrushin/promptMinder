/** @jest-environment node */

const unstableCacheCalls = []
const revalidateTagMock = jest.fn()
const mockDataCacheRevalidateTag = jest.fn()
const mockCdnRevalidateTags = jest.fn()

jest.mock('vinext/shims/cache', () => ({
  getDataCacheHandler: () => ({ revalidateTag: (...args) => mockDataCacheRevalidateTag(...args) }),
  _revalidateCdnTags: (...args) => mockCdnRevalidateTags(...args),
}), { virtual: true })

jest.mock('next/cache', () => ({
  unstable_cache: jest.fn((fn, keyParts, options) => {
    const wrapped = (...args) => {
      unstableCacheCalls.push({ keyParts, options, args })
      return fn(...args)
    }
    return wrapped
  }),
  revalidateTag: (...args) => revalidateTagMock(...args),
}))

jest.mock('@clerk/nextjs/server', () => ({
  auth: jest.fn(),
}))

jest.mock('@/lib/auth.js', () => ({
  requireUserId: jest.fn(),
}))

jest.mock('@/lib/team-request.js', () => ({
  resolveTeamContext: jest.fn(),
}))

jest.mock('@/lib/prompt-workflow.js', () => ({
  buildPromptAccessScope: jest.fn(() => 'scope'),
  createChangeRequest: jest.fn(),
  createPromptDirect: jest.fn(),
  isTeamApprovalEnabled: jest.fn(async () => false),
}))

jest.mock('@/lib/skill-version', () => ({
  prepareSkillVersion: jest.fn(async (_db, payload) => payload),
}))

jest.mock('@/lib/db.js', () => ({
  db: {
    select: jest.fn(),
    selectDistinct: jest.fn(),
    insert: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  },
}))

import { NextRequest } from 'next/server'
import { db } from '@/lib/db.js'
import { auth } from '@clerk/nextjs/server'
import { requireUserId } from '@/lib/auth.js'
import { resolveTeamContext } from '@/lib/team-request.js'
import { getSharedPrompt } from '@/lib/shared-prompt.js'
import { listCatalogSkills } from '@/lib/skills-catalog.js'
import { listPublicPromptsCached } from '@/lib/public-catalog.js'
import { POST as updatePrompt, DELETE as deletePrompt } from '@/app/api/prompts/[id]/route.js'
import { POST as sharePrompt } from '@/app/api/prompts/share/[id]/route.js'
import { POST as likePrompt, DELETE as unlikePrompt } from '@/app/api/prompts/like/route.js'
import { CACHE_TAGS, sharedPromptLineageTag, sharedPromptTag } from '@/lib/cache-utils.js'

function makeChain(result) {
  const chain = {
    from: jest.fn(() => chain),
    where: jest.fn(() => chain),
    orderBy: jest.fn(() => chain),
    limit: jest.fn(() => chain),
    offset: jest.fn(() => chain),
    values: jest.fn(() => chain),
    set: jest.fn(() => chain),
    onConflictDoNothing: jest.fn(() => chain),
    returning: jest.fn(() => chain),
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  }
  return chain
}

describe('Zero-KV cache hygiene regressions', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    unstableCacheCalls.length = 0
    delete process.env.VINEXT_CLOUDFLARE_BUILD
  })

  it('getSharedPrompt tags per-prompt and per-lineage caches without global SHARED_PROMPTS avalanche tag', async () => {
    const promptId = '11111111-1111-4111-8111-111111111111'
    const lineageId = '22222222-2222-4222-8222-222222222222'
    db.select
      .mockReturnValueOnce(
        makeChain([
          {
            id: promptId,
            lineageId,
            title: 'Shared',
            content: 'Body',
            isPublic: true,
            createdAt: new Date('2026-01-01T00:00:00.000Z'),
            updatedAt: new Date('2026-01-01T00:00:00.000Z'),
          },
        ])
      )
      .mockReturnValueOnce(
        makeChain([
          { id: promptId, version: '1.0.0', createdAt: new Date('2026-01-01T00:00:00.000Z') },
        ])
      )

    const prompt = await getSharedPrompt(promptId)
    expect(prompt.title).toBe('Shared')
    expect(prompt.versions).toHaveLength(1)
    expect(unstableCacheCalls).toHaveLength(2)
    expect(unstableCacheCalls[0].options.tags).toEqual([sharedPromptTag(promptId)])
    expect(unstableCacheCalls[1].options.tags).toEqual([sharedPromptLineageTag(lineageId)])
    expect(unstableCacheCalls.flatMap((c) => c.options.tags)).not.toContain(CACHE_TAGS.SHARED_PROMPTS)
  })

  it('listCatalogSkills caches bounded default browse pages but skips unstable_cache for search and deep pages', async () => {
    const setupRows = () => {
      db.select
        .mockReturnValueOnce(
          makeChain([
            {
              id: 's1',
              name: 'Skill',
              description: 'Desc',
              source: 'src',
              installs: 10,
              licenseSpdx: 'MIT',
              auditStatus: 'verified',
              hasContent: true,
              syncedAt: new Date('2026-01-01T00:00:00.000Z'),
            },
          ])
        )
        .mockReturnValueOnce(makeChain([{ value: 1 }]))
    }

    setupRows()
    await listCatalogSkills({ search: '', sort: 'popular', page: 1, pageSize: 20 })
    expect(unstableCacheCalls).toHaveLength(1)

    setupRows()
    await listCatalogSkills({ search: 'arbitrary user query', sort: 'popular', page: 1, pageSize: 20 })
    expect(unstableCacheCalls).toHaveLength(1)

    setupRows()
    await listCatalogSkills({ search: '', sort: 'popular', page: 6, pageSize: 20 })
    expect(unstableCacheCalls).toHaveLength(1)
  })

  it('listPublicPromptsCached skips list unstable_cache for unknown categories or deep pages', async () => {
    const mockListSelects = () => {
      db.select
        .mockReturnValueOnce(makeChain([{ value: 0 }]))
        .mockReturnValueOnce(makeChain([]))
    }

    db.selectDistinct.mockReturnValueOnce(makeChain([{ category: '通用' }]))
    mockListSelects()
    await listPublicPromptsCached({ language: 'zh', category: 'nonexistent-bot-category', page: 1 })
    // Only categories query hit unstable_cache, NOT public-prompts-list.
    expect(unstableCacheCalls.map((c) => c.keyParts)).toEqual([['public-prompts-categories']])

    unstableCacheCalls.length = 0
    db.selectDistinct.mockReturnValueOnce(makeChain([{ category: '通用' }]))
    mockListSelects()
    await listPublicPromptsCached({ language: 'zh', category: '通用', page: 1 })
    expect(unstableCacheCalls.map((c) => c.keyParts)).toEqual([
      ['public-prompts-categories'],
      ['public-prompts-list'],
    ])
  })

  it('DELETE /api/prompts/[id] skips revalidation for private prompts and revalidates for public prompts', async () => {
    requireUserId.mockResolvedValue('user-1')

    // Private prompt delete
    resolveTeamContext.mockResolvedValueOnce({
      teamId: null,
      db: {
        select: jest.fn(() =>
          makeChain([{ id: 'p-priv', createdBy: 'user-1', userId: 'user-1', teamId: null, isPublic: false }])
        ),
        delete: jest.fn(() => makeChain([])),
      },
      teamService: null,
    })
    const resPrivate = await deletePrompt(new NextRequest('http://localhost/api/prompts/p-priv', { method: 'DELETE' }), {
      params: Promise.resolve({ id: 'p-priv' }),
    })
    expect(resPrivate.status).toBe(200)
    expect(revalidateTagMock).not.toHaveBeenCalled()

    // Public prompt delete
    resolveTeamContext.mockResolvedValueOnce({
      teamId: null,
      db: {
        select: jest.fn(() =>
          makeChain([{ id: 'p-pub', createdBy: 'user-1', userId: 'user-1', teamId: null, lineageId: 'lin-1', isPublic: true }])
        ),
        delete: jest.fn(() => makeChain([])),
      },
      teamService: null,
    })
    const resPublic = await deletePrompt(new NextRequest('http://localhost/api/prompts/p-pub', { method: 'DELETE' }), {
      params: Promise.resolve({ id: 'p-pub' }),
    })
    expect(resPublic.status).toBe(200)
    expect(revalidateTagMock).toHaveBeenCalledWith(sharedPromptTag('p-pub'), { expire: 0 })
    expect(revalidateTagMock).toHaveBeenCalledWith(sharedPromptLineageTag('lin-1'), { expire: 0 })
    expect(revalidateTagMock).toHaveBeenCalledWith(CACHE_TAGS.SHARED_PROMPTS, { expire: 0 })
  })

  it('POST /api/prompts/[id] avoids invalidating lineage or global SHARED_PROMPTS on content-only edits and hard-expires on unshare', async () => {
    requireUserId.mockResolvedValue('user-1')
    resolveTeamContext.mockResolvedValueOnce({
      teamId: null,
      db: {
        select: jest.fn(() =>
          makeChain([
            {
              id: 'p-pub',
              createdBy: 'user-1',
              userId: 'user-1',
              teamId: null,
              lineageId: 'lin-1',
              isPublic: true,
            },
          ])
        ),
        update: jest.fn(() => makeChain([])),
      },
      teamService: null,
    })

    const res = await updatePrompt(
      new NextRequest('http://localhost/api/prompts/p-pub', {
        method: 'POST',
        body: JSON.stringify({ title: 'Updated title' }),
      }),
      { params: Promise.resolve({ id: 'p-pub' }) }
    )
    expect(res.status).toBe(200)
    expect(revalidateTagMock).toHaveBeenCalledTimes(1)
    expect(revalidateTagMock).toHaveBeenCalledWith(sharedPromptTag('p-pub'), 'max')

    // Unsharing hard-expires both the prompt and its lineage versions tag.
    revalidateTagMock.mockClear()
    resolveTeamContext.mockResolvedValueOnce({
      teamId: null,
      db: {
        select: jest.fn(() =>
          makeChain([
            {
              id: 'p-pub',
              createdBy: 'user-1',
              userId: 'user-1',
              teamId: null,
              lineageId: 'lin-1',
              isPublic: true,
            },
          ])
        ),
        update: jest.fn(() => makeChain([])),
      },
      teamService: null,
    })
    const unshareRes = await updatePrompt(
      new NextRequest('http://localhost/api/prompts/p-pub', {
        method: 'POST',
        body: JSON.stringify({ is_public: false }),
      }),
      { params: Promise.resolve({ id: 'p-pub' }) }
    )
    expect(unshareRes.status).toBe(200)
    expect(revalidateTagMock).toHaveBeenCalledWith(sharedPromptTag('p-pub'), { expire: 0 })
    expect(revalidateTagMock).toHaveBeenCalledWith(sharedPromptLineageTag('lin-1'), { expire: 0 })
    expect(revalidateTagMock).toHaveBeenCalledWith(CACHE_TAGS.SHARED_PROMPTS, { expire: 0 })
  })

  it('POST /api/prompts/[id] retries hard invalidation when the prompt is already private', async () => {
    requireUserId.mockResolvedValue('user-1')
    resolveTeamContext.mockResolvedValueOnce({
      teamId: null,
      db: {
        select: jest.fn(() =>
          makeChain([
            {
              id: 'p-pub',
              createdBy: 'user-1',
              userId: 'user-1',
              teamId: null,
              lineageId: 'lin-1',
              isPublic: false,
            },
          ])
        ),
        update: jest.fn(() => makeChain([])),
      },
      teamService: null,
    })

    const retryRes = await updatePrompt(
      new NextRequest('http://localhost/api/prompts/p-pub', {
        method: 'POST',
        body: JSON.stringify({ is_public: false }),
      }),
      { params: Promise.resolve({ id: 'p-pub' }) }
    )

    expect(retryRes.status).toBe(200)
    expect(revalidateTagMock).toHaveBeenCalledWith(sharedPromptTag('p-pub'), { expire: 0 })
    expect(revalidateTagMock).toHaveBeenCalledWith(sharedPromptLineageTag('lin-1'), { expire: 0 })
    expect(revalidateTagMock).toHaveBeenCalledWith(CACHE_TAGS.SHARED_PROMPTS, { expire: 0 })
  })

  it('POST /api/prompts/[id] leaves a public row unchanged until failed invalidation recovers', async () => {
    process.env.VINEXT_CLOUDFLARE_BUILD = '1'
    requireUserId.mockResolvedValue('user-1')
    const firstUpdate = jest.fn(() => makeChain([]))
    const secondUpdate = jest.fn(() => makeChain([]))
    const publicPrompt = {
      id: 'p-pub',
      createdBy: 'user-1',
      userId: 'user-1',
      teamId: null,
      lineageId: 'lin-1',
      isPublic: true,
    }
    const context = (update) => ({
      teamId: null,
      db: {
        select: jest.fn(() => makeChain([publicPrompt])),
        update,
      },
      teamService: null,
    })
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {})

    try {
      resolveTeamContext.mockResolvedValueOnce(context(firstUpdate))
      mockDataCacheRevalidateTag.mockRejectedValueOnce(new Error('cache unavailable'))
      const failedRes = await updatePrompt(
        new NextRequest('http://localhost/api/prompts/p-pub', {
          method: 'POST',
          body: JSON.stringify({ is_public: false }),
        }),
        { params: Promise.resolve({ id: 'p-pub' }) }
      )
      expect(failedRes.status).toBe(500)
      expect(firstUpdate).not.toHaveBeenCalled()

      resolveTeamContext.mockResolvedValueOnce(context(secondUpdate))
      mockDataCacheRevalidateTag.mockResolvedValue(undefined)
      const recoveredRes = await updatePrompt(
        new NextRequest('http://localhost/api/prompts/p-pub', {
          method: 'POST',
          body: JSON.stringify({ is_public: false }),
        }),
        { params: Promise.resolve({ id: 'p-pub' }) }
      )
      expect(recoveredRes.status).toBe(200)
      expect(secondUpdate).toHaveBeenCalledTimes(1)
      expect(mockDataCacheRevalidateTag).toHaveBeenCalledTimes(4)
    } finally {
      errorSpy.mockRestore()
      delete process.env.VINEXT_CLOUDFLARE_BUILD
    }
  })

  it('POST /api/prompts/share/[id] invalidates prompt, lineage, and SHARED_PROMPTS tags', async () => {
    requireUserId.mockResolvedValue('user-1')
    resolveTeamContext.mockResolvedValueOnce({
      teamId: null,
      db: {
        select: jest.fn(() =>
          makeChain([
            {
              id: 'p-1',
              createdBy: 'user-1',
              userId: 'user-1',
              teamId: null,
              lineageId: 'lin-9',
              isPublic: false,
            },
          ])
        ),
        update: jest.fn(() => makeChain([])),
      },
      teamService: null,
    })

    const res = await sharePrompt(
      new NextRequest('http://localhost/api/prompts/share/p-1', { method: 'POST' }),
      { params: Promise.resolve({ id: 'p-1' }) }
    )
    expect(res.status).toBe(200)
    expect(revalidateTagMock).toHaveBeenCalledWith(sharedPromptTag('p-1'), 'max')
    expect(revalidateTagMock).toHaveBeenCalledWith(sharedPromptLineageTag('lin-9'), 'max')
    expect(revalidateTagMock).toHaveBeenCalledWith(CACHE_TAGS.SHARED_PROMPTS, 'max')
  })

  it('POST and DELETE /api/prompts/like do not flush the global PUBLIC_PROMPTS cache', async () => {
    auth.mockResolvedValue({ userId: 'user-1' })
    db.insert.mockReturnValueOnce(makeChain([{ id: 'like-1' }]))
    db.update.mockReturnValueOnce(makeChain([{ likes: 12 }]))

    const likeRes = await likePrompt(
      new NextRequest('http://localhost/api/prompts/like', {
        method: 'POST',
        body: JSON.stringify({ promptId: 'pub-1' }),
      })
    )
    expect(likeRes.status).toBe(200)
    expect(revalidateTagMock).not.toHaveBeenCalled()

    db.delete.mockReturnValueOnce(makeChain([{ id: 'like-1' }]))
    db.update.mockReturnValueOnce(makeChain([{ likes: 11 }]))
    const unlikeRes = await unlikePrompt(
      new NextRequest('http://localhost/api/prompts/like?promptId=pub-1', { method: 'DELETE' })
    )
    expect(unlikeRes.status).toBe(200)
    expect(revalidateTagMock).not.toHaveBeenCalled()
  })
})
