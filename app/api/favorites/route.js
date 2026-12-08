import { NextResponse } from 'next/server'
import { requireUserId } from '@/lib/auth.js'
import { db } from '@/lib/db.js'
import { handleApiError } from '@/lib/handle-api-error.js'
import { resolveTeamContext } from '@/lib/team-request.js'
import { getClerkUsersMap } from '@/lib/clerk-users.js'
import { eq, and, desc, count as countFn, getTableColumns, isNotNull } from 'drizzle-orm'
import { favorites, prompts } from '@/drizzle/schema/index.js'
import { toSnakeCase } from '@/lib/case-utils.js'
import { buildPromptAccessScope } from '@/lib/prompt-workflow.js'

const promptSummaryColumns = { ...getTableColumns(prompts), hasSkillPackage: isNotNull(prompts.skillPackage) }
delete promptSummaryColumns.skillPackage

export async function GET(request) {
  try {
    const userId = await requireUserId()
    const { teamId, db, teamService } = await resolveTeamContext(request, userId, {
      requireMembership: false,
      allowMissingTeam: true
    })

    if (teamId) {
      await teamService.requireMembership(teamId, userId)
    }

    const { searchParams } = new URL(request.url)
    const page = parseInt(searchParams.get('page') || '1', 10)
    const limit = parseInt(searchParams.get('limit') || '20', 10)
    const offset = (page - 1) * limit

    const teamCondition = buildPromptAccessScope({ teamId, userId })

    // Select summary columns directly in the join to avoid a second prompts round-trip
    const [promptRows, countResult] = await Promise.all([
      db.select(promptSummaryColumns)
        .from(favorites)
        .innerJoin(prompts, eq(favorites.promptId, prompts.id))
        .where(and(eq(favorites.userId, userId), teamCondition))
        .orderBy(desc(favorites.createdAt))
        .limit(limit)
        .offset(offset),
      db.select({ value: countFn() })
        .from(favorites)
        .innerJoin(prompts, eq(favorites.promptId, prompts.id))
        .where(and(eq(favorites.userId, userId), teamCondition))
    ])

    const total = countResult[0]?.value || 0

    if (!promptRows.length) {
      return NextResponse.json({
        prompts: [],
        pagination: { page, limit, total: 0, totalPages: 0 }
      })
    }

    let orderedPrompts = promptRows.map(toSnakeCase)

    if (orderedPrompts.length > 0) {
      const userIds = Array.from(new Set(orderedPrompts.map(p => p.created_by).filter(Boolean)))

      if (userIds.length > 0) {
        const userMap = await getClerkUsersMap(userIds)
        orderedPrompts = orderedPrompts.map(prompt => {
          const profile = userMap.get(prompt.created_by)
          return {
            ...prompt,
            creator: profile
              ? {
                  id: profile.id,
                  fullName: profile.fullName,
                  firstName: profile.firstName,
                  lastName: profile.lastName,
                  username: profile.username,
                  imageUrl: profile.imageUrl,
                  email: profile.email,
                }
              : null,
          }
        })
      }
    }

    return NextResponse.json({
      prompts: orderedPrompts,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
    })
  } catch (error) {
    return handleApiError(error, 'Unable to load favorites')
  }
}

export async function POST(request) {
  try {
    const userId = await requireUserId()
    const { promptId } = await request.json()

    if (!promptId) {
      return NextResponse.json({ error: 'promptId is required' }, { status: 400 })
    }

    const [promptRows, existingRows] = await Promise.all([
      db.select({ id: prompts.id }).from(prompts).where(eq(prompts.id, promptId)).limit(1),
      db.select({ id: favorites.id }).from(favorites)
        .where(and(eq(favorites.userId, userId), eq(favorites.promptId, promptId)))
        .limit(1),
    ])

    if (!promptRows[0]) {
      return NextResponse.json({ error: 'Prompt not found' }, { status: 404 })
    }

    if (existingRows[0]) {
      return NextResponse.json({ favorited: true, message: 'Already favorited' })
    }

    await db.insert(favorites).values({ userId, promptId })

    return NextResponse.json({ favorited: true }, { status: 201 })
  } catch (error) {
    return handleApiError(error, 'Unable to add favorite')
  }
}

export async function DELETE(request) {
  try {
    const userId = await requireUserId()
    const { searchParams } = new URL(request.url)
    const promptId = searchParams.get('promptId')

    if (!promptId) {
      return NextResponse.json({ error: 'promptId is required' }, { status: 400 })
    }

    await db.delete(favorites).where(and(eq(favorites.userId, userId), eq(favorites.promptId, promptId)))

    return NextResponse.json({ favorited: false })
  } catch (error) {
    return handleApiError(error, 'Unable to remove favorite')
  }
}
