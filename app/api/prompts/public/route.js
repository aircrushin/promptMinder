import { NextResponse } from 'next/server'
import { db } from '@/lib/db.js'
import { auth } from '@clerk/nextjs/server'
import { eq, and, inArray } from 'drizzle-orm'
import { promptLikes } from '@/drizzle/schema/index.js'
import { listPublicPromptsCached } from '@/lib/public-catalog.js'

const PUBLIC_CACHE_HEADERS = {
    'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
}

export async function GET(request) {
    try {
        const { searchParams } = new URL(request.url)
        const language = searchParams.get('lang') || 'zh'
        const category = searchParams.get('category') || ''
        const parsedPage = Number.parseInt(searchParams.get('page') || '1', 10)
        const parsedPageSize = Number.parseInt(searchParams.get('pageSize') || '20', 10)
        const page = Number.isSafeInteger(parsedPage) ? Math.max(1, parsedPage) : 1
        const pageSize = Number.isSafeInteger(parsedPageSize) ? Math.min(100, Math.max(1, parsedPageSize)) : 20
        const sortBy = searchParams.get('sortBy') || 'created_at'
        const sortOrder = searchParams.get('sortOrder') || 'desc'
        const includeCategories = searchParams.get('includeCategories') !== 'false'
        const includeUserLikes = searchParams.get('includeUserLikes') !== 'false'

        const cachedResult = await listPublicPromptsCached({
            language,
            category,
            page,
            pageSize,
            sortBy,
            sortOrder,
            includeCategories,
        })

        if (!includeUserLikes) {
            return NextResponse.json(cachedResult, { headers: PUBLIC_CACHE_HEADERS })
        }

        const { userId } = await auth()
        let promptsList = cachedResult.prompts

        if (userId && promptsList.length > 0) {
            const promptIds = promptsList.map((p) => p.id)
            const likesData = await db
                .select({ promptId: promptLikes.promptId })
                .from(promptLikes)
                .where(and(eq(promptLikes.userId, userId), inArray(promptLikes.promptId, promptIds)))

            const userLikedPrompts = new Set(likesData.map((l) => l.promptId))
            promptsList = promptsList.map((p) => ({
                ...p,
                userLiked: userLikedPrompts.has(p.id),
            }))
        }

        return NextResponse.json(
            {
                ...cachedResult,
                prompts: promptsList,
            },
            {
                headers: { 'Cache-Control': 'private, no-store' },
            }
        )
    } catch (error) {
        console.error('Error in public prompts API:', error)
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
    }
}
