import React from 'react'
import { render, screen, act, waitFor } from '@testing-library/react'
import { toSnakeCase } from '@/lib/case-utils.js'
import { extractVariables, replaceVariables, isValidVariableName } from '@/lib/promptVariables.js'
import { ApiClient } from '@/lib/api-client.js'
import { getClerkUsersMap, clearClerkUserCache } from '@/lib/clerk-users.js'
import { LanguageProvider, useLanguage } from '@/contexts/LanguageContext.js'
import { formatPromptDate } from '@/components/prompt/PromptGrid.jsx'
import { clerkClient } from '@clerk/nextjs/server'

jest.mock('@clerk/nextjs/server', () => ({
  auth: jest.fn(),
  clerkClient: jest.fn(),
}))

describe('Performance optimizations regression & behavior tests', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    clearClerkUserCache()
  })

  describe('toSnakeCase cached key conversion', () => {
    it('converts nested objects, arrays, and preserves Date instances and primitives', () => {
      const createdAt = new Date('2026-01-01T00:00:00Z')
      const input = {
        id: 'p1',
        teamId: 't1',
        hasSkillPackage: true,
        createdAt,
        nestedObj: { innerKeyName: 'val', unchanged: 42 },
        items: [{ firstItem: 1 }, null, 'raw'],
      }

      const out = toSnakeCase(input)
      expect(out).toEqual({
        id: 'p1',
        team_id: 't1',
        has_skill_package: true,
        created_at: createdAt,
        nested_obj: { inner_key_name: 'val', unchanged: 42 },
        items: [{ first_item: 1 }, null, 'raw'],
      })
      expect(out.created_at).toBe(createdAt)
    })
  })

  describe('promptVariables fast-path and Set deduplication', () => {
    it('returns empty array fast when no template delimiters exist', () => {
      expect(extractVariables('plain prompt without variables')).toEqual([])
      expect(replaceVariables('plain prompt', { a: '1' })).toBe('plain prompt')
    })

    it('extracts unique trimmed variable names in encounter order', () => {
      expect(extractVariables('Hello {{ name }}, {{role}} and {{ name }}!')).toEqual([
        'name',
        'role',
      ])
      expect(replaceVariables('Hello {{ name }}, {{missing}}', { name: 'Alice' })).toBe(
        'Hello Alice, {{missing}}'
      )
      expect(isValidVariableName('user_name-1')).toBe(true)
      expect(isValidVariableName('1invalid')).toBe(false)
    })
  })

  describe('getClerkUsersMap TTL cache & in-flight deduplication', () => {
    it('caches profiles across calls and deduplicates concurrent requests', async () => {
      let resolveBatch
      const getUserList = jest.fn(
        () =>
          new Promise((resolve) => {
            resolveBatch = resolve
          })
      )
      clerkClient.mockResolvedValue({ users: { getUserList } })

      const p1 = getClerkUsersMap(['user_1', 'user_2'])
      const p2 = getClerkUsersMap(['user_2', 'user_1'])

      await waitFor(() => expect(getUserList).toHaveBeenCalledTimes(1))

      resolveBatch({
        data: [
          {
            id: 'user_1',
            fullName: 'Alice',
            firstName: 'Alice',
            lastName: 'Smith',
            username: 'alice',
            imageUrl: 'https://example.com/a.png',
            primaryEmailAddressId: 'e1',
            emailAddresses: [{ id: 'e1', emailAddress: 'alice@example.com' }],
          },
          {
            id: 'user_2',
            fullName: 'Bob',
            username: 'bob',
            emailAddresses: [{ id: 'e2', emailAddress: 'bob@example.com' }],
          },
        ],
      })

      const [map1, map2] = await Promise.all([p1, p2])
      expect(map1.get('user_1')?.email).toBe('alice@example.com')
      expect(map2.get('user_2')?.fullName).toBe('Bob')

      // Subsequent call hits in-memory cache with 0 Clerk API calls
      const map3 = await getClerkUsersMap(['user_1'])
      expect(map3.get('user_1')?.displayName).toBe('Alice')
      expect(getUserList).toHaveBeenCalledTimes(1)
    })
  })

  describe('ApiClient in-flight GET deduplication', () => {
    const originalFetch = global.fetch

    afterEach(() => {
      global.fetch = originalFetch
    })

    it('shares one fetch across identical concurrent GET requests and clears after settlement', async () => {
      const resolvers = []
      const fetchMock = jest.fn(
        () =>
          new Promise((resolve) => {
            resolvers.push(resolve)
          })
      )
      global.fetch = fetchMock

      const client = new ApiClient()
      const r1 = client.request('/api/prompts?page=1', { teamId: 'team-1' })
      const r2 = client.request('/api/prompts?page=1', { teamId: 'team-1' })
      const r3 = client.request('/api/prompts?page=1', { teamId: 'team-2' })

      expect(fetchMock).toHaveBeenCalledTimes(2)

      resolvers[0]({
        ok: true,
        json: async () => ({ prompts: [{ id: '1' }] }),
      })
      resolvers[1]({
        ok: true,
        json: async () => ({ prompts: [{ id: 'team2' }] }),
      })

      const [d1, d2, d3] = await Promise.all([r1, r2, r3])
      expect(d1).toEqual({ prompts: [{ id: '1' }] })
      expect(d2).toEqual(d1)
      expect(d3).toEqual({ prompts: [{ id: 'team2' }] })

      // After completion, a new GET executes a fresh fetch
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ prompts: [{ id: '2' }] }),
      })
      const d4 = await client.request('/api/prompts?page=1', { teamId: 'team-1' })
      expect(d4).toEqual({ prompts: [{ id: '2' }] })
      expect(global.fetch).toHaveBeenCalledTimes(1)
    })
  })

  describe('LanguageProvider memoization and mount efficiency', () => {
    it('avoids extra mount re-render when localStorage has no saved override', () => {
      window.localStorage.removeItem('language')
      const renderSpy = jest.fn()

      function Consumer() {
        const ctx = useLanguage()
        renderSpy(ctx)
        return <span data-testid="lang">{ctx.language}</span>
      }

      render(
        <LanguageProvider>
          <Consumer />
        </LanguageProvider>
      )

      expect(screen.getByTestId('lang')).toHaveTextContent('zh')
      expect(renderSpy).toHaveBeenCalledTimes(1)
    })

    it('updates context cleanly on toggleLanguage', () => {
      window.localStorage.removeItem('language')
      let latestCtx

      function Consumer() {
        latestCtx = useLanguage()
        return <span data-testid="lang">{latestCtx.language}</span>
      }

      render(
        <LanguageProvider>
          <Consumer />
        </LanguageProvider>
      )

      act(() => {
        latestCtx.toggleLanguage()
      })
      expect(screen.getByTestId('lang')).toHaveTextContent('en')
    })
  })

  describe('formatPromptDate cached formatting', () => {
    it('formats valid ISO dates consistently and handles empty/invalid values', () => {
      const iso = '2026-01-15T12:30:00.000Z'
      const first = formatPromptDate(iso)
      const second = formatPromptDate(iso)
      expect(first).toBeTruthy()
      expect(second).toBe(first)
      expect(formatPromptDate('')).toBe('')
      expect(formatPromptDate('not-a-date')).toBe('')
    })
  })
})
