import React from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import { SkillCatalog } from '@/components/skill/SkillCatalog'
import { LanguageProvider } from '@/contexts/LanguageContext'

const stableSearchParams = new URLSearchParams()

jest.mock('next/navigation', () => ({
  useRouter() {
    return {
      push: jest.fn(),
      replace: jest.fn(),
      prefetch: jest.fn(),
      back: jest.fn(),
      forward: jest.fn(),
      refresh: jest.fn(),
    }
  },
  useSearchParams() {
    return stableSearchParams
  },
  usePathname() {
    return '/skills'
  },
}))

jest.mock('@/components/skill/PremiumCollection', () => ({
  PremiumCollection: () => null,
}))

const emptyPagination = { page: 1, total: 0, totalPages: 1 }

function renderCatalog(props) {
  return render(
    <LanguageProvider>
      <SkillCatalog
        skills={[]}
        pagination={emptyPagination}
        search=""
        sort="popular"
        {...props}
      />
    </LanguageProvider>
  )
}

describe('SkillCatalog', () => {
  const originalFetch = global.fetch

  afterEach(() => {
    global.fetch = originalFetch
  })

  it('shows the empty catalog state when the list loaded successfully', () => {
    renderCatalog()

    expect(screen.getByText('还没有可展示的 Skill')).toBeInTheDocument()
  })

  it('retries the public skills API and recovers when the build fallback is shown', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        skills: [{
          id: 's1',
          name: 'Recovered Skill',
          description: 'Loaded after quota recovery',
          source: 'example',
          installs: 3,
          hasContent: true,
        }],
        pagination: { page: 1, total: 1, totalPages: 1 },
      }),
    })

    renderCatalog({ catalogUnavailable: true })

    expect(screen.getByText('暂时无法加载 Skills 目录')).toBeInTheDocument()

    await waitFor(() => {
      expect(screen.getByText('Recovered Skill')).toBeInTheDocument()
    })
    expect(global.fetch).toHaveBeenCalledWith('/api/skills?', expect.any(Object))
  })
})
