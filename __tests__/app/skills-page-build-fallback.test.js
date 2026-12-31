/** @jest-environment node */

import SkillsPage from '@/app/skills/page'
import { listCatalogSkills } from '@/lib/skills-catalog'

jest.mock('@/lib/skills-catalog', () => ({
  listCatalogSkills: jest.fn(),
}))

jest.mock('@/components/skill/SkillCatalog', () => ({
  SkillCatalog: (props) => props,
}))

jest.mock('next/navigation', () => ({
  unstable_rethrow: jest.fn(),
}))

function quotaError() {
  const neonError = new Error(
    'Server error (HTTP status 402): {"message":"Your account or project has exceeded the quota. Upgrade your plan to increase limits."}'
  )
  const error = new Error('Failed query: select count(*) from "catalog_skills"')
  error.cause = neonError
  return error
}

describe('SkillsPage build fallback', () => {
  const originalPhase = process.env.NEXT_PHASE

  beforeEach(() => {
    jest.clearAllMocks()
  })

  afterEach(() => {
    if (originalPhase === undefined) {
      delete process.env.NEXT_PHASE
    } else {
      process.env.NEXT_PHASE = originalPhase
    }
  })

  it('returns catalog data unchanged when the database is available', async () => {
    process.env.NEXT_PHASE = 'phase-production-build'
    const result = {
      skills: [{ id: 's1', name: 'Skill' }],
      pagination: { page: 1, total: 1, totalPages: 1 },
    }
    listCatalogSkills.mockResolvedValue(result)

    const element = await SkillsPage()

    expect(element.props.skills).toEqual(result.skills)
    expect(element.props.pagination).toEqual(result.pagination)
    expect(element.props.catalogUnavailable).toBeUndefined()
  })

  it('renders a fallback during production builds when Neon quota is exceeded', async () => {
    process.env.NEXT_PHASE = 'phase-production-build'
    listCatalogSkills.mockRejectedValue(quotaError())
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {})

    const element = await SkillsPage()

    expect(element.props.catalogUnavailable).toBe(true)
    expect(element.props.skills).toEqual([])
    expect(consoleError).toHaveBeenCalled()
    consoleError.mockRestore()
  })

  it('does not hide quota errors at runtime', async () => {
    process.env.NEXT_PHASE = 'phase-production-server'
    const error = quotaError()
    listCatalogSkills.mockRejectedValue(error)

    await expect(SkillsPage()).rejects.toBe(error)
  })

  it('does not hide non-quota database errors during production builds', async () => {
    process.env.NEXT_PHASE = 'phase-production-build'
    const error = new Error('Failed query: select count(*) from "catalog_skills"')
    error.cause = new Error('relation "catalog_skills" does not exist')
    listCatalogSkills.mockRejectedValue(error)

    await expect(SkillsPage()).rejects.toBe(error)
  })
})
