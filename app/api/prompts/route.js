import { NextResponse } from 'next/server'
import { requireUserId } from '@/lib/auth.js'
import { resolveTeamContext } from '@/lib/team-request.js'
import { handleApiError } from '@/lib/handle-api-error.js'
import { getClerkUsersMap } from '@/lib/clerk-users.js'
import { or, and, eq, inArray, ilike, desc, count as countFn, getTableColumns, isNotNull } from 'drizzle-orm'
import { favorites, prompts } from '@/drizzle/schema/index.js'
import { toSnakeCase } from '@/lib/case-utils.js'
import {
  buildPromptAccessScope,
  createChangeRequest,
  createPromptDirect,
  ensureLineage,
  isTeamApprovalEnabled,
  listPendingCountsByLineage,
  listSubscriptionsByLineageForUser,
} from '@/lib/prompt-workflow.js'

function buildPromptConditions({ teamId, userId, tag, search }) {
  const conditions = [buildPromptAccessScope({ teamId, userId })]

  if (tag) {
    conditions.push(ilike(prompts.tags, `%${tag}%`))
  }

  if (search) {
    conditions.push(or(ilike(prompts.title, `%${search}%`), ilike(prompts.description, `%${search}%`)))
  }

  return and(...conditions)
}

const summaryColumns = { ...getTableColumns(prompts), hasSkillPackage: isNotNull(prompts.skillPackage) };
delete summaryColumns.skillPackage;

export async function GET(request) {
  try {
    const userId = await requireUserId(request)
    const { teamId, db, teamService } = await resolveTeamContext(request, userId, {
      requireMembership: false,
      allowMissingTeam: true
    })

    if (teamId) {
      await teamService.requireMembership(teamId, userId)
    }

    const { searchParams } = new URL(request.url)
    const tag = searchParams.get('tag')
    const search = searchParams.get('search')
    const page = parseInt(searchParams.get('page') || '1', 10)
    const limit = parseInt(searchParams.get('limit') || '10', 10)
    const offset = (page - 1) * limit

    const whereCondition = buildPromptConditions({ teamId, userId, tag, search })

    const [dataResult, countResult] = await Promise.all([
      db.select(summaryColumns).from(prompts).where(whereCondition).orderBy(desc(prompts.createdAt)).limit(limit).offset(offset),
      db.select({ value: countFn() }).from(prompts).where(whereCondition)
    ])

    let promptList = dataResult.map(toSnakeCase)
    const total = countResult[0]?.value || 0

    if (promptList.length > 0) {
      const promptIds = promptList.map((item) => item.id).filter(Boolean)
      const lineageIds = teamId
        ? Array.from(new Set(promptList.map((item) => item.lineage_id).filter(Boolean)))
        : []
      const creatorUserIds = Array.from(new Set(promptList.map((p) => p.created_by).filter(Boolean)))

      const [pendingCountsMap, subscriptionSet, favoriteRows, userMap] = await Promise.all([
        teamId && lineageIds.length > 0
          ? listPendingCountsByLineage(db, { teamId, lineageIds })
          : Promise.resolve(new Map()),
        teamId && lineageIds.length > 0
          ? listSubscriptionsByLineageForUser(db, { teamId, lineageIds, userId })
          : Promise.resolve(new Set()),
        promptIds.length > 0
          ? db
              .select({ promptId: favorites.promptId })
              .from(favorites)
              .where(and(eq(favorites.userId, userId), inArray(favorites.promptId, promptIds)))
              .catch(() => [])
          : Promise.resolve([]),
        creatorUserIds.length > 0
          ? getClerkUsersMap(creatorUserIds)
          : Promise.resolve(new Map()),
      ])

      const favoriteSet = new Set(favoriteRows.map((row) => row.promptId))

      promptList = promptList.map((prompt) => {
        const pendingCount = teamId ? (pendingCountsMap.get(prompt.lineage_id) || 0) : 0
        const profile = userMap.get(prompt.created_by)
        const creator = profile
          ? {
              id: profile.id,
              fullName: profile.fullName,
              firstName: profile.firstName,
              lastName: profile.lastName,
              username: profile.username,
              imageUrl: profile.imageUrl,
              email: profile.email,
            }
          : null
        return {
          ...prompt,
          pending_count: pendingCount,
          has_pending_requests: pendingCount > 0,
          is_subscribed: teamId ? subscriptionSet.has(prompt.lineage_id) : false,
          is_favorited: favoriteSet.has(prompt.id),
          creator,
        }
      })
    }

    return NextResponse.json({
      prompts: promptList,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      }
    }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    return handleApiError(error, 'Unable to load prompts')
  }
}

export async function POST(request) {
  try {
    const userId = await requireUserId(request)
    const { teamId, db, teamService } = await resolveTeamContext(request, userId, {
      requireMembership: false,
      allowMissingTeam: true
    })

    let targetTeamId = null
    if (teamId) {
      await teamService.requireMembership(teamId, userId)
      targetTeamId = teamId
    }

    const data = await request.json()

    if (!data?.title || !data?.content) {
      return NextResponse.json({ error: 'title and content are required' }, { status: 400 })
    }

    if (targetTeamId && (await isTeamApprovalEnabled(db, targetTeamId))) {
      const lineageId = await ensureLineage(db, {
        teamId: targetTeamId,
        title: data.title,
        userId,
      })

      const changeRequest = await createChangeRequest(db, {
        teamId: targetTeamId,
        lineageId,
        requestType: 'create_prompt',
        submitterUserId: userId,
        proposal: {
          title: data.title,
          content: data.content,
          skill_package: data.skill_package,
          description: data.description || null,
          tags: data.tags || null,
          version: data.version || null,
          projectId: data.projectId || null,
        },
      })

      return NextResponse.json(
        {
          mode: 'approval_required',
          change_request: changeRequest,
        },
        { status: 201 }
      )
    }

    const prompt = await createPromptDirect(db, {
      teamId: targetTeamId,
      userId,
      data,
    })

    return NextResponse.json(prompt, { status: 201 })
  } catch (error) {
    return handleApiError(error, 'Unable to create prompt')
  }
}
