const QUOTA_PATTERNS = [
  /HTTP status 402\b/,
  /exceeded the quota/i,
]

export function isNeonQuotaExceededError(error) {
  const seen = new Set()
  let current = error

  while (current && typeof current === 'object' && !seen.has(current)) {
    seen.add(current)
    const message = typeof current.message === 'string' ? current.message : ''
    if (QUOTA_PATTERNS.some((pattern) => pattern.test(message))) {
      return true
    }
    current = current.cause
  }

  return typeof error === 'string' && QUOTA_PATTERNS.some((pattern) => pattern.test(error))
}

export function isProductionBuildPhase() {
  return process.env.NEXT_PHASE === 'phase-production-build'
}
