import { NextResponse } from 'next/server'
import { requireUserId } from '@/lib/auth.js'
import { resolveTeamContext } from '@/lib/team-request.js'
import { handleApiError } from '@/lib/handle-api-error.js'
import { createCommentOnChangeRequest, getChangeRequestById, listCommentsByRequest } from '@/lib/prompt-workflow.js'

async function resolveCommentContext(request, paramsPromise) {
  const { requestId } = await paramsPromise
  if (!requestId) throw new Error('requestId missing in route params')
  const userId = await requireUserId()
  const { teamId, db, teamService } = await resolveTeamContext(request, userId, { requireMembership: true, allowMissingTeam: false })
  await teamService.requireMembership(teamId, userId)
  const changeRequest = await getChangeRequestById(db, requestId)
  if (!changeRequest || changeRequest.team_id !== teamId) return { notFound: true }
  return { requestId, userId, db, changeRequest }
}

export async function GET(request, { params }) {
  try {
    const ctx = await resolveCommentContext(request, params)
    if (ctx.notFound) return NextResponse.json({ error: 'Change request not found' }, { status: 404 })
    return NextResponse.json({ comments: await listCommentsByRequest(ctx.db, ctx.requestId) })
  } catch (error) {
    return handleApiError(error, 'Unable to load comments')
  }
}

export async function POST(request, { params }) {
  try {
    const ctx = await resolveCommentContext(request, params)
    if (ctx.notFound) return NextResponse.json({ error: 'Change request not found' }, { status: 404 })
    const body = await request.json().catch(() => ({}))
    const comment = await createCommentOnChangeRequest(ctx.db, {
      request: ctx.changeRequest,
      content: body?.content || '',
      authorUserId: ctx.userId,
      mentionUserIds: Array.isArray(body?.mention_user_ids) ? body.mention_user_ids : [],
    })
    return NextResponse.json({ comment }, { status: 201 })
  } catch (error) {
    return handleApiError(error, 'Unable to add comment')
  }
}
