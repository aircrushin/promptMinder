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

export function sharedPromptLineageTag(lineageId) {
  return `shared-prompt-lineage:${lineageId}`
}

export function safeRevalidateTag(tag, profile = 'max') {
  if (!tag) return
  try {
    revalidateTag(tag, profile)
  } catch {
    // Ignore outside Next.js request/cache lifecycle (e.g. unit tests or CLI scripts).
  }
}
