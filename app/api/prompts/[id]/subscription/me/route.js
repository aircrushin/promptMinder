import { NextResponse } from 'next/server'
import { requireUserId } from '@/lib/auth.js'
import { resolveTeamContext } from '@/lib/team-request.js'
import { handleApiError } from '@/lib/handle-api-error.js'
import {
  WORKFLOW_EVENT_TYPES,
  addSubscription,
  getPromptByScope,
  getSubscriptionState,
  recordWorkflowEvent,
  removeSubscription,
} from '@/lib/prompt-workflow.js'

async function resolveSubscriptionContext(request, params, { requireTeam = false } = {}) {
  const { id: promptId } = await params
  if (!promptId) throw new Error('Prompt id missing in route params')
  const userId = await requireUserId()
  const { teamId, db, teamService } = await resolveTeamContext(request, userId, {
    requireMembership: false,
    allowMissingTeam: true,
  })
  if (!teamId) {
    return requireTeam
      ? { response: NextResponse.json({ error: 'Subscriptions are only available in team workspaces' }, { status: 409 }) }
      : { response: NextResponse.json({ subscribed: false }) }
  }
  await teamService.requireMembership(teamId, userId)
  const prompt = await getPromptByScope(db, { promptId, teamId, userId })
  if (!prompt) return { response: NextResponse.json({ error: 'Prompt not found' }, { status: 404 }) }
  return { userId, teamId, db, prompt }
}

async function toggleSubscription(request, params, subscribe) {
  const ctx = await resolveSubscriptionContext(request, params, { requireTeam: true })
  if (ctx.response) return ctx.response
  const { db, teamId, userId, prompt } = ctx
  await (subscribe ? addSubscription : removeSubscription)(db, { teamId, lineageId: prompt.lineage_id, userId })
  await recordWorkflowEvent(db, {
    teamId,
    lineageId: prompt.lineage_id,
    eventType: subscribe ? WORKFLOW_EVENT_TYPES.SUBSCRIPTION_CREATED : WORKFLOW_EVENT_TYPES.SUBSCRIPTION_REMOVED,
    actorUserId: userId,
    payload: { prompt_id: prompt.id },
  })
  return NextResponse.json({ subscribed: subscribe })
}

export async function GET(request, { params }) {
  try {
    const ctx = await resolveSubscriptionContext(request, params)
    if (ctx.response) return ctx.response
    const subscribed = await getSubscriptionState(ctx.db, { teamId: ctx.teamId, lineageId: ctx.prompt.lineage_id, userId: ctx.userId })
    return NextResponse.json({ subscribed })
  } catch (error) {
    return handleApiError(error, 'Unable to load subscription state')
  }
}

export async function POST(request, { params }) {
  try { return await toggleSubscription(request, params, true) }
  catch (error) { return handleApiError(error, 'Unable to subscribe prompt changes') }
}

export async function DELETE(request, { params }) {
  try { return await toggleSubscription(request, params, false) }
  catch (error) { return handleApiError(error, 'Unable to unsubscribe prompt changes') }
}
