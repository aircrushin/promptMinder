import { unstable_rethrow } from 'next/navigation'
import { SkillCatalog } from '@/components/skill/SkillCatalog'
import { isNeonQuotaExceededError, isProductionBuildPhase } from '@/lib/neon-unavailable'
import { listCatalogSkills } from '@/lib/skills-catalog'

export const revalidate = 21600

export const metadata = {
  title: 'Agent Skills 专区',
  description: '发现、审查并添加可复用的 Agent Skills 到 PromptMinder 工作区。',
  alternates: { canonical: '/skills' },
}

const EMPTY_CATALOG = {
  skills: [],
  pagination: { page: 1, total: 0, totalPages: 1 },
}

export default async function SkillsPage() {
  try {
    const result = await listCatalogSkills()
    return <SkillCatalog {...result} search="" sort="popular" />
  } catch (error) {
    unstable_rethrow(error)

    // Public catalog prerender should not fail the whole deploy when Neon
    // rejects queries for quota. Runtime requests still surface the error.
    if (isProductionBuildPhase() && isNeonQuotaExceededError(error)) {
      console.error('Error fetching skills catalog during build:', error.message)
      return <SkillCatalog {...EMPTY_CATALOG} search="" sort="popular" catalogUnavailable />
    }

    throw error
  }
}
