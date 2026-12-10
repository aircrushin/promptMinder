import { NextResponse } from 'next/server'
import { desc } from 'drizzle-orm'
import { requireUserId } from '@/lib/auth.js'
import { handleApiError } from '@/lib/handle-api-error.js'
import { resolveTeamContext } from '@/lib/team-request.js'
import { TEAM_ROLES } from '@/lib/team-service.js'
import { ApiError, assert } from '@/lib/api-error.js'
import { prompts } from '@/drizzle/schema/index.js'
import { toSnakeCase } from '@/lib/case-utils.js'
import { allocateNextVersion } from '@/lib/prompt-versions.js'
import {
  WORKFLOW_EVENT_TYPES,
  buildPromptVersionScope,
  createChangeRequest,
  createPromptDirect,
  getPromptByScope,
  isTeamApprovalEnabled,
  recordWorkflowEvent,
} from '@/lib/prompt-workflow.js'
import { CACHE_TAGS, safeRevalidateTag, sharedPromptLineageTag, sharedPromptTag } from '@/lib/cache-utils.js'

export async function POST(request, { params }) {
  try {
    const { id: sourceId } = await params
    if (!sourceId) throw new Error('Prompt id missing in route params')
    const userId = await requireUserId(request)
    const { teamId, db, teamService } = await resolveTeamContext(request, userId, { requireMembership: false, allowMissingTeam: true })
    const membership = teamId ? await teamService.requireMembership(teamId, userId) : null

    const source = await getPromptByScope(db, { promptId: sourceId, teamId, userId })
    assert(source, 404, 'Prompt version not found')

    const isCreator = source.created_by === userId || source.user_id === userId
    const isManager = membership && [TEAM_ROLES.ADMIN, TEAM_ROLES.OWNER].includes(membership.role)
    assert(isCreator || isManager, 403, 'Only the creator or team managers can restore this version')

    const siblings = (await db.select().from(prompts).where(buildPromptVersionScope({ prompt: source, teamId, userId })).orderBy(desc(prompts.createdAt))).map(toSnakeCase)
    assert(siblings.length > 0, 404, 'Prompt version not found')

    const latest = siblings[0]
    assert(latest.id !== source.id, 409, 'This version is already the latest')

    const nextVersion = allocateNextVersion(siblings.map((item) => item.version), latest.version)
    const baseProposal = {
      title: latest.title,
      content: source.content,
      skill_package: source.skill_package,
      description: source.description || null,
      tags: source.tags || null,
      version: nextVersion,
      projectId: latest.project_id || source.project_id || null,
    }
    const restoredFrom = { id: source.id, version: source.version }

    if (teamId && (await isTeamApprovalEnabled(db, teamId))) {
      const changeRequest = await createChangeRequest(db, {
        teamId,
        lineageId: source.lineage_id || latest.lineage_id,
        basePromptId: latest.id,
        requestType: 'create_version',
        submitterUserId: userId,
        proposal: baseProposal,
      })
      return NextResponse.json({ mode: 'approval_required', change_request: changeRequest, restored_from: restoredFrom, proposed_version: nextVersion })
    }

    const restored = await createPromptDirect(db, {
      teamId: teamId || null,
      userId,
      lineageId: source.lineage_id || latest.lineage_id || null,
      data: { ...baseProposal, is_public: latest.is_public ?? false, cover_img: source.cover_img || latest.cover_img || null },
    })

    if (teamId && restored.lineage_id) {
      await recordWorkflowEvent(db, {
        teamId,
        lineageId: restored.lineage_id,
        eventType: WORKFLOW_EVENT_TYPES.VERSION_RESTORED,
        actorUserId: userId,
        payload: { restored_from_id: source.id, restored_from_version: source.version, new_prompt_id: restored.id, new_version: restored.version },
      })
    }

    if (restored.is_public) {
      safeRevalidateTag(sharedPromptTag(restored.id))
      if (restored.lineage_id) {
        safeRevalidateTag(sharedPromptLineageTag(restored.lineage_id))
      }
      safeRevalidateTag(CACHE_TAGS.SHARED_PROMPTS)
    }

    return NextResponse.json({ mode: 'restored', prompt: restored, restored_from: restoredFrom }, { status: 201 })
  } catch (error) {
    return handleApiError(error, error instanceof ApiError ? error.message : 'Unable to restore prompt version')
  }
}
