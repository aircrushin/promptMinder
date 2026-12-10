import { prepareSkillVersion } from '@/lib/skill-version';
import { NextResponse } from 'next/server'
import { requireUserId } from '@/lib/auth.js'
import { handleApiError } from '@/lib/handle-api-error.js'
import { resolveTeamContext } from '@/lib/team-request.js'
import { TEAM_ROLES } from '@/lib/team-service.js'
import { eq, and } from 'drizzle-orm'
import { prompts } from '@/drizzle/schema/index.js'
import { toSnakeCase } from '@/lib/case-utils.js'
import {
  buildPromptAccessScope,
  createChangeRequest,
  createPromptDirect,
  isTeamApprovalEnabled,
} from '@/lib/prompt-workflow.js'
import {
  CACHE_TAGS,
  revalidateTagBeforeMutation,
  safeRevalidateTag,
  sharedPromptLineageTag,
  sharedPromptTag,
} from '@/lib/cache-utils.js'

function isCreator(prompt, userId) {
  return prompt.created_by === userId || prompt.user_id === userId
}

function ensureManagerPermission(membership) {
  return membership && [TEAM_ROLES.ADMIN, TEAM_ROLES.OWNER].includes(membership.role)
}

async function loadPromptContext(request, paramsPromise, selectFields) {
  const { id } = await paramsPromise
  if (!id) throw new Error('Prompt id missing in route params')
  const userId = await requireUserId(request)
  const { teamId, db, teamService } = await resolveTeamContext(request, userId, {
    requireMembership: false,
    allowMissingTeam: true,
  })
  const membership = teamId ? await teamService.requireMembership(teamId, userId) : null
  const query = selectFields ? db.select(selectFields) : db.select()
  const rows = await query
    .from(prompts)
    .where(and(eq(prompts.id, id), buildPromptAccessScope({ teamId, userId })))
    .limit(1)
  const prompt = rows[0] ? toSnakeCase(rows[0]) : null
  return { id, userId, teamId, db, membership, prompt }
}

function buildPromptMutationWhere(id, prompt) {
  const conditions = [eq(prompts.id, id)]
  if (prompt.team_id) conditions.push(eq(prompts.teamId, prompt.team_id))
  return and(...conditions)
}

export async function GET(request, { params }) {
  try {
    const { prompt } = await loadPromptContext(request, params)
    if (!prompt) return NextResponse.json({ error: 'Prompt not found' }, { status: 404 })
    return NextResponse.json(prompt, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    return handleApiError(error, 'Unable to load prompt')
  }
}

export async function POST(request, { params }) {
  try {
    const { id, userId, teamId, db, membership, prompt } = await loadPromptContext(request, params)
    if (!prompt) return NextResponse.json({ error: 'Prompt not found' }, { status: 404 })

    const payload = await request.json()
    const approvalEnabled = teamId && await isTeamApprovalEnabled(db, teamId)
    if (!isCreator(prompt, userId) && !ensureManagerPermission(membership)
      && !(approvalEnabled && prompt.skill_package)) {
      return NextResponse.json({ error: 'Only the creator or team managers can update this prompt' }, { status: 403 })
    }
    const proposal = await prepareSkillVersion(db, payload, prompt, { teamId, userId })
    if (approvalEnabled) {
      const changeRequest = await createChangeRequest(db, {
        teamId,
        lineageId: prompt.lineage_id,
        basePromptId: prompt.id,
        requestType: 'create_version',
        submitterUserId: userId,
        proposal,
      })
      return NextResponse.json({ mode: 'approval_required', change_request: changeRequest })
    }

    if (proposal.skill_package) {
      const published = await createPromptDirect(db, {
        teamId, userId, lineageId: prompt.lineage_id, data: { ...proposal, is_public: false },
      })
      return NextResponse.json({ mode: 'version_created', prompt: published }, { status: 201 })
    }

    const updateData = { updatedAt: new Date() }
    if (payload.title !== undefined) updateData.title = payload.title
    if (payload.content !== undefined) updateData.content = payload.content
    if (payload.description !== undefined) updateData.description = payload.description
    if (payload.is_public !== undefined) updateData.isPublic = payload.is_public
    if (payload.tags !== undefined) updateData.tags = payload.tags
    if (payload.image_url !== undefined || payload.cover_img !== undefined) {
      updateData.coverImg = payload.cover_img ?? payload.image_url
    }
    if (payload.version !== undefined) updateData.version = payload.version
    if (payload.projectId !== undefined) updateData.projectId = payload.projectId

    if (Object.keys(updateData).length === 1) {
      return NextResponse.json({ message: 'No changes supplied' })
    }

    const visibilityChanged =
      updateData.isPublic !== undefined && Boolean(updateData.isPublic) !== Boolean(prompt.is_public)
    const unshared = visibilityChanged && !updateData.isPublic
    const retryingUnshare = updateData.isPublic === false && !prompt.is_public
    const versionChanged =
      updateData.version !== undefined && updateData.version !== prompt.version
    const invalidationProfile = unshared || retryingUnshare ? { expire: 0 } : 'max'
    const revocationProfile = { expire: 0, revocation: true }
    const shouldInvalidatePrompt = prompt.is_public || visibilityChanged || retryingUnshare

    // A hard revocation must complete before the database becomes private. If
    // the cache is unavailable, the mutation fails and can be retried after
    // the cache recovers without ever committing an unprotected private row.
    if (unshared || retryingUnshare) {
      await revalidateTagBeforeMutation(sharedPromptTag(id), revocationProfile)
      if (prompt.lineage_id) {
        await revalidateTagBeforeMutation(sharedPromptLineageTag(prompt.lineage_id), revocationProfile)
      }
      await revalidateTagBeforeMutation(CACHE_TAGS.SHARED_PROMPTS, revocationProfile)
    }

    await db.update(prompts).set(updateData).where(buildPromptMutationWhere(id, prompt))

    if (unshared || retryingUnshare) {
      await revalidateTagBeforeMutation(sharedPromptTag(id), revocationProfile)
      if (prompt.lineage_id) {
        await revalidateTagBeforeMutation(sharedPromptLineageTag(prompt.lineage_id), revocationProfile)
      }
      await revalidateTagBeforeMutation(CACHE_TAGS.SHARED_PROMPTS, revocationProfile)
    }

    if (shouldInvalidatePrompt && !unshared && !retryingUnshare) {
      safeRevalidateTag(sharedPromptTag(id), invalidationProfile)
    }
    if ((visibilityChanged || (prompt.is_public && versionChanged)) && prompt.lineage_id && !unshared) {
      safeRevalidateTag(sharedPromptLineageTag(prompt.lineage_id), invalidationProfile)
    }
    if (visibilityChanged && !unshared) {
      safeRevalidateTag(CACHE_TAGS.SHARED_PROMPTS)
    }

    return NextResponse.json({ message: 'Prompt updated successfully' })
  } catch (error) {
    return handleApiError(error, 'Unable to update prompt')
  }
}

export async function DELETE(request, { params }) {
  try {
    const { id, userId, db, membership, prompt } = await loadPromptContext(request, params, {
      id: prompts.id,
      createdBy: prompts.createdBy,
      userId: prompts.userId,
      teamId: prompts.teamId,
      lineageId: prompts.lineageId,
      isPublic: prompts.isPublic,
    })
    if (!prompt) return NextResponse.json({ error: 'Prompt not found' }, { status: 404 })
    if (!isCreator(prompt, userId) && !ensureManagerPermission(membership)) {
      return NextResponse.json({ error: 'Only the creator or team managers can delete this prompt' }, { status: 403 })
    }

    if (prompt.is_public) {
      await revalidateTagBeforeMutation(sharedPromptTag(id))
      if (prompt.lineage_id) {
        await revalidateTagBeforeMutation(sharedPromptLineageTag(prompt.lineage_id))
      }
      await revalidateTagBeforeMutation(CACHE_TAGS.SHARED_PROMPTS)
    }

    await db.delete(prompts).where(buildPromptMutationWhere(id, prompt))

    if (prompt.is_public) {
      await revalidateTagBeforeMutation(sharedPromptTag(id), { expire: 0, revocation: true })
      if (prompt.lineage_id) {
        await revalidateTagBeforeMutation(sharedPromptLineageTag(prompt.lineage_id), { expire: 0, revocation: true })
      }
      await revalidateTagBeforeMutation(CACHE_TAGS.SHARED_PROMPTS, { expire: 0, revocation: true })
    }

    return NextResponse.json({ message: 'Prompt deleted successfully' })
  } catch (error) {
    return handleApiError(error, 'Unable to delete prompt')
  }
}
