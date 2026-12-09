import { revalidateTag } from 'next/cache'

export const CACHE_TAGS = {
  PUBLIC_PROMPTS: 'public-prompts',
  PUBLIC_TAGS: 'public-tags',
  SHARED_PROMPTS: 'shared-prompts',
  CONTRIBUTION_STATS: 'contribution-stats',
}

export function sharedPromptTag(id) {
  return `shared-prompt:${id}`
}

export function safeRevalidateTag(tag) {
  if (!tag) return
  try {
    revalidateTag(tag, 'max')
  } catch {
    // Ignore outside Next.js request/cache lifecycle (e.g. unit tests or CLI scripts).
  }
}
