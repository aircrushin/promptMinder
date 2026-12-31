import { revalidateTag } from 'next/cache'
import { invalidatePublicReadTag } from '@/lib/public-read-cache.js'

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
  void invalidatePublicReadTag(tag)
}

/**
 * Hard-expire a tag before a visibility-revoking database mutation.
 *
 * vinext's public revalidateTag API queues its async cache work until the
 * route boundary drains. A revocation must wait for the data cache first, or
 * a failed invalidation can commit a private row while the old public body
 * remains readable from another handler. The regular Next.js path retains
 * its synchronous API semantics.
 */
export async function revalidateTagBeforeMutation(tag, profile = { expire: 0, revocation: true }) {
  if (!tag) return

  if (process.env.VINEXT_CLOUDFLARE_BUILD !== '1') {
    safeRevalidateTag(tag, profile?.revocation ? { expire: 0 } : profile)
    await invalidatePublicReadTag(tag)
    return
  }

  const { getDataCacheHandler, _revalidateCdnTags } = await import('vinext/shims/cache')
  const durations = typeof profile === 'object' ? profile : undefined
  await getDataCacheHandler().revalidateTag(tag, durations)
  await _revalidateCdnTags(tag, durations)
  await invalidatePublicReadTag(tag)
}
