import { cache } from 'react'
import { unstable_cache } from 'next/cache'
import { eq, and, desc } from 'drizzle-orm'
import { db } from '@/lib/db.js'
import { prompts } from '@/drizzle/schema/index.js'
import { toSnakeCase } from '@/lib/case-utils.js'
import { CACHE_TAGS, sharedPromptTag } from '@/lib/cache-utils.js'

export const SHARED_PROMPT_REVALIDATE_SECONDS = 3600

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function serializeDates(record) {
  if (!record || typeof record !== 'object') return record
  const next = { ...record }
  if (next.created_at instanceof Date) next.created_at = next.created_at.toISOString()
  if (next.updated_at instanceof Date) next.updated_at = next.updated_at.toISOString()
  return next
}

async function fetchSharedPromptFromDb(id) {
  const rows = await db
    .select()
    .from(prompts)
    .where(and(eq(prompts.id, id), eq(prompts.isPublic, true)))
    .limit(1)

  if (!rows[0]) {
    return null
  }

  const prompt = serializeDates(toSnakeCase(rows[0]))

  const versionRows = await db
    .select({ id: prompts.id, version: prompts.version, createdAt: prompts.createdAt })
    .from(prompts)
    .where(and(eq(prompts.lineageId, rows[0].lineageId), eq(prompts.isPublic, true)))
    .orderBy(desc(prompts.createdAt))

  prompt.versions = versionRows.map((row) => serializeDates(toSnakeCase(row)))

  return prompt
}

export const getSharedPrompt = cache(async (id) => {
  if (typeof id !== 'string' || !UUID_REGEX.test(id)) {
    return null
  }

  const getCached = unstable_cache(
    () => fetchSharedPromptFromDb(id),
    ['shared-prompt', id],
    {
      revalidate: SHARED_PROMPT_REVALIDATE_SECONDS,
      tags: [CACHE_TAGS.SHARED_PROMPTS, sharedPromptTag(id)],
    }
  )

  return getCached()
})
