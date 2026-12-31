import { unstable_cache } from 'next/cache'
import { eq, and, desc, asc, count as countFn } from 'drizzle-orm'
import { db } from '@/lib/db.js'
import { publicPrompts, publicTags } from '@/drizzle/schema/index.js'
import { toSnakeCase } from '@/lib/case-utils.js'
import { CACHE_TAGS } from '@/lib/cache-utils.js'
import { withPublicReadCache } from '@/lib/public-read-cache.js'

export const PUBLIC_CATALOG_REVALIDATE_SECONDS = 3600
const PUBLIC_CATALOG_STALE_SECONDS = 7 * 24 * 3600
const MAX_CACHED_PUBLIC_PAGE = 5
const DEFAULT_PUBLIC_PAGE_SIZE = 20
const MAX_CACHED_CATEGORY_LENGTH = 64

function serializeDates(record) {
  if (!record || typeof record !== 'object') return record
  const next = { ...record }
  if (next.created_at instanceof Date) next.created_at = next.created_at.toISOString()
  if (next.updated_at instanceof Date) next.updated_at = next.updated_at.toISOString()
  return next
}

const getCachedPublicCategories = unstable_cache(
  async (language) => {
    const rows = await db
      .selectDistinct({ category: publicPrompts.category })
      .from(publicPrompts)
      .where(eq(publicPrompts.language, language))

    return [...new Set(rows.map((r) => r.category).filter(Boolean))]
  },
  ['public-prompts-categories'],
  {
    revalidate: PUBLIC_CATALOG_REVALIDATE_SECONDS,
    tags: [CACHE_TAGS.PUBLIC_PROMPTS],
  }
)

async function fetchPublicPromptsListFromDb({ language, category, page, pageSize, sortBy, sortOrder }) {
  const conditions = [eq(publicPrompts.language, language)]
  if (category) {
    conditions.push(eq(publicPrompts.category, category))
  }
  const whereCondition = and(...conditions)

  const validSortFields = { created_at: publicPrompts.createdAt, likes: publicPrompts.likes }
  const orderCol = validSortFields[sortBy] || publicPrompts.createdAt
  const orderFn = sortOrder === 'asc' ? asc : desc
  const requestedOffset = (page - 1) * pageSize

  const fetchRows = (offset) =>
    db
      .select({
        id: publicPrompts.id,
        title: publicPrompts.title,
        roleCategory: publicPrompts.roleCategory,
        content: publicPrompts.content,
        category: publicPrompts.category,
        createdAt: publicPrompts.createdAt,
        likes: publicPrompts.likes,
      })
      .from(publicPrompts)
      .where(whereCondition)
      .orderBy(orderFn(orderCol))
      .limit(pageSize)
      .offset(offset)

  const [countResult, initialDataRows] = await Promise.all([
    db.select({ value: countFn() }).from(publicPrompts).where(whereCondition),
    fetchRows(requestedOffset),
  ])

  const total = countResult[0]?.value || 0
  const totalPages = Math.ceil(total / pageSize)
  const currentPage = Math.max(1, Math.min(page, totalPages || 1))
  const offset = (currentPage - 1) * pageSize

  const dataRows = currentPage === page ? initialDataRows : await fetchRows(offset)

  const prompts = dataRows.map((p) => ({
    id: p.id,
    category: p.category || (language === 'zh' ? '通用' : 'General'),
    role: p.roleCategory || p.title,
    prompt: p.content,
    title: p.title,
    created_at: p.createdAt instanceof Date ? p.createdAt.toISOString() : p.createdAt,
    likes: p.likes || 0,
    userLiked: false,
  }))

  return {
    prompts,
    language,
    pagination: {
      total,
      totalPages,
      currentPage,
      pageSize,
      hasNextPage: currentPage < totalPages,
      hasPreviousPage: currentPage > 1,
    },
  }
}

const getCachedPublicPromptsList = unstable_cache(
  fetchPublicPromptsListFromDb,
  ['public-prompts-list'],
  {
    revalidate: PUBLIC_CATALOG_REVALIDATE_SECONDS,
    tags: [CACHE_TAGS.PUBLIC_PROMPTS],
  }
)

export async function listPublicPromptsCached({
  language = 'zh',
  category = '',
  page = 1,
  pageSize = DEFAULT_PUBLIC_PAGE_SIZE,
  sortBy = 'created_at',
  sortOrder = 'desc',
  includeCategories = true,
} = {}) {
  const normalizedLang = language === 'en' ? 'en' : 'zh'
  const normalizedCategory = String(category || '').trim()
  const normalizedPage = Math.max(1, Number.isSafeInteger(page) ? page : 1)
  const normalizedPageSize = Math.min(
    100,
    Math.max(1, Number.isSafeInteger(pageSize) ? pageSize : DEFAULT_PUBLIC_PAGE_SIZE)
  )
  const normalizedSortBy = sortBy === 'likes' ? 'likes' : 'created_at'
  const normalizedSortOrder = sortOrder === 'asc' ? 'asc' : 'desc'

  const queryParams = {
    language: normalizedLang,
    category: normalizedCategory,
    page: normalizedPage,
    pageSize: normalizedPageSize,
    sortBy: normalizedSortBy,
    sortOrder: normalizedSortOrder,
  }
  const isBoundedListQuery =
    normalizedPage <= MAX_CACHED_PUBLIC_PAGE &&
    normalizedPageSize === DEFAULT_PUBLIC_PAGE_SIZE &&
    normalizedCategory.length <= MAX_CACHED_CATEGORY_LENGTH

  const loadCatalog = async () => {
    if (!normalizedCategory) {
      const [listResult, categories] = await Promise.all([
        isBoundedListQuery ? getCachedPublicPromptsList(queryParams) : fetchPublicPromptsListFromDb(queryParams),
        includeCategories ? getCachedPublicCategories(normalizedLang) : Promise.resolve([]),
      ])
      return {
        ...listResult,
        categories,
      }
    }

    const categories = includeCategories ? await getCachedPublicCategories(normalizedLang) : []
    const isKnownCategory = !includeCategories || categories.includes(normalizedCategory)
    const listResult =
      isBoundedListQuery && isKnownCategory
        ? await getCachedPublicPromptsList(queryParams)
        : await fetchPublicPromptsListFromDb(queryParams)

    return {
      ...listResult,
      categories,
    }
  }

  if (!isBoundedListQuery) {
    return loadCatalog()
  }

  return withPublicReadCache({
    key: `public-prompts:${JSON.stringify({ ...queryParams, includeCategories })}`,
    tags: [CACHE_TAGS.PUBLIC_PROMPTS],
    ttlSeconds: PUBLIC_CATALOG_REVALIDATE_SECONDS,
    staleSeconds: PUBLIC_CATALOG_STALE_SECONDS,
    load: loadCatalog,
  })
}

async function fetchPublicTagsFromDb({ category, activeOnly }) {
  const conditions = []
  if (activeOnly) {
    conditions.push(eq(publicTags.isActive, true))
  }
  if (category) {
    conditions.push(eq(publicTags.category, category))
  }

  let query = db.select().from(publicTags)
  if (conditions.length > 0) {
    query = query.where(and(...conditions))
  }

  const rows = await query.orderBy(asc(publicTags.sortOrder), asc(publicTags.name))
  return rows.map((row) => serializeDates(toSnakeCase(row)))
}

const getCachedPublicTags = unstable_cache(
  fetchPublicTagsFromDb,
  ['public-tags-list'],
  {
    revalidate: PUBLIC_CATALOG_REVALIDATE_SECONDS,
    tags: [CACHE_TAGS.PUBLIC_TAGS],
  }
)

export async function listPublicTagsCached({ category = '', activeOnly = true } = {}) {
  const params = {
    category: String(category || '').trim(),
    activeOnly: activeOnly !== false,
  }
  if (params.category.length > MAX_CACHED_CATEGORY_LENGTH) {
    return fetchPublicTagsFromDb(params)
  }
  return withPublicReadCache({
    key: `public-tags:${JSON.stringify(params)}`,
    tags: [CACHE_TAGS.PUBLIC_TAGS],
    ttlSeconds: PUBLIC_CATALOG_REVALIDATE_SECONDS,
    staleSeconds: PUBLIC_CATALOG_STALE_SECONDS,
    load: () => getCachedPublicTags(params),
  })
}
