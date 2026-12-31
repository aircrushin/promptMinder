import { isNeonQuotaExceededError, isProductionBuildPhase } from '@/lib/neon-unavailable'

describe('isNeonQuotaExceededError', () => {
  it('detects Neon HTTP 402 quota errors wrapped by Drizzle', () => {
    const neonError = new Error(
      'Server error (HTTP status 402): {"message":"Your account or project has exceeded the quota. Upgrade your plan to increase limits."}'
    )
    const drizzleError = new Error('Failed query: select count(*) from "catalog_skills"')
    drizzleError.cause = neonError

    expect(isNeonQuotaExceededError(drizzleError)).toBe(true)
  })

  it('does not treat unrelated query or application errors as quota failures', () => {
    const schemaError = new Error('Failed query: select count(*) from "catalog_skills"')
    schemaError.cause = new Error('relation "catalog_skills" does not exist')

    expect(isNeonQuotaExceededError(schemaError)).toBe(false)
    expect(isNeonQuotaExceededError(new Error('skill.syncedAt.toISOString is not a function'))).toBe(false)
    expect(isNeonQuotaExceededError(null)).toBe(false)
  })
})

describe('isProductionBuildPhase', () => {
  const originalPhase = process.env.NEXT_PHASE

  afterEach(() => {
    if (originalPhase === undefined) {
      delete process.env.NEXT_PHASE
    } else {
      process.env.NEXT_PHASE = originalPhase
    }
  })

  it('is true only during next production builds', () => {
    process.env.NEXT_PHASE = 'phase-production-build'
    expect(isProductionBuildPhase()).toBe(true)

    process.env.NEXT_PHASE = 'phase-production-server'
    expect(isProductionBuildPhase()).toBe(false)
  })
})
