import { NextResponse } from 'next/server'
import { requireUserId } from '@/lib/auth.js'
import { resolveTeamContext } from '@/lib/team-request.js'
import { handleApiError } from '@/lib/handle-api-error.js'
import { TEAM_ROLES } from '@/lib/team-service.js'
import { eq, and } from 'drizzle-orm'
import { prompts } from '@/drizzle/schema/index.js'
import { toSnakeCase } from '@/lib/case-utils.js'
import { buildPromptAccessScope } from '@/lib/prompt-workflow.js'
import { CACHE_TAGS, safeRevalidateTag, sharedPromptLineageTag, sharedPromptTag } from '@/lib/cache-utils.js'

export async function POST(request, { params }) {
  try {
    const { id: promptId } = await params
    if (!promptId) {
      return NextResponse.json({ error: 'Prompt id is required' }, { status: 400 })
    }

    const userId = await requireUserId()
    const { teamId, db, teamService } = await resolveTeamContext(request, userId, {
      requireMembership: false,
      allowMissingTeam: true,
    })

    let membership = null
    if (teamId) {
      membership = await teamService.requireMembership(teamId, userId)
    }

    const rows = await db
      .select({ id: prompts.id, createdBy: prompts.createdBy, userId: prompts.userId, teamId: prompts.teamId, lineageId: prompts.lineageId, isPublic: prompts.isPublic })
      .from(prompts)
      .where(and(eq(prompts.id, promptId), buildPromptAccessScope({ teamId, userId })))
      .limit(1)
    const prompt = rows[0] ? toSnakeCase(rows[0]) : null

    if (!prompt) {
      return NextResponse.json({ error: 'Prompt not found' }, { status: 404 })
    }

    const isOwner = prompt.created_by === userId || prompt.user_id === userId
    const canShare = isOwner || [TEAM_ROLES.ADMIN, TEAM_ROLES.OWNER].includes(membership?.role)

    if (!canShare) {
      return NextResponse.json({ error: '只有创建者或团队管理员可以分享提示词' }, { status: 403 })
    }

    if (prompt.is_public) {
      return NextResponse.json({ message: 'Prompt already shared' })
    }

    const updateConditions = [eq(prompts.id, promptId)]
    if (prompt.team_id) {
      updateConditions.push(eq(prompts.teamId, prompt.team_id))
    }

    await db.update(prompts).set({ isPublic: true, updatedAt: new Date() }).where(and(...updateConditions))
    safeRevalidateTag(sharedPromptTag(promptId))
    if (prompt.lineage_id) {
      safeRevalidateTag(sharedPromptLineageTag(prompt.lineage_id))
    }
    safeRevalidateTag(CACHE_TAGS.SHARED_PROMPTS)

    return NextResponse.json({ message: 'Prompt shared successfully' })
  } catch (error) {
    return handleApiError(error, 'Unable to share prompt')
  }
}
