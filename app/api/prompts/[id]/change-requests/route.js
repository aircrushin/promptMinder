import { NextResponse } from 'next/server'
import { prepareSkillVersion } from '@/lib/skill-version'
import { requireUserId } from '@/lib/auth.js'
import { resolveTeamContext } from '@/lib/team-request.js'
import { handleApiError } from '@/lib/handle-api-error.js'
import { createChangeRequest, getPromptByScope, isTeamApprovalEnabled, listChangeRequestsByLineage } from '@/lib/prompt-workflow.js'

async function resolvePromptTeamContext(request, params) {
  const { id: promptId } = await params
  if (!promptId) throw new Error('Prompt id missing in route params')
  const userId = await requireUserId(request)
  const { teamId, db, teamService } = await resolveTeamContext(request, userId, { requireMembership: true, allowMissingTeam: false })
  await teamService.requireMembership(teamId, userId)
  return { promptId, userId, teamId, db }
}

export async function GET(request, { params }) {
  try {
    const { promptId, userId, teamId, db } = await resolvePromptTeamContext(request, params)
    const prompt = await getPromptByScope(db, { promptId, teamId, userId })
    if (!prompt) return NextResponse.json({ error: 'Prompt not found' }, { status: 404 })
    const status = new URL(request.url).searchParams.get('status') || 'all'
    const requests = await listChangeRequestsByLineage(db, { teamId, lineageId: prompt.lineage_id, status })
    return NextResponse.json({ change_requests: requests })
  } catch (error) {
    return handleApiError(error, 'Unable to load change requests')
  }
}

export async function POST(request, { params }) {
  try {
    const { promptId, userId, teamId, db } = await resolvePromptTeamContext(request, params)
    if (!(await isTeamApprovalEnabled(db, teamId))) {
      return NextResponse.json({ error: 'Approval workflow is disabled for this team' }, { status: 409 })
    }
    const prompt = await getPromptByScope(db, { promptId, teamId, userId })
    if (!prompt) return NextResponse.json({ error: 'Prompt not found' }, { status: 404 })
    const payload = await request.json().catch(() => ({}))
    const proposal = await prepareSkillVersion(db, payload, prompt, { teamId, userId })
    const changeRequest = await createChangeRequest(db, {
      teamId,
      lineageId: prompt.lineage_id,
      basePromptId: prompt.id,
      requestType: 'create_version',
      submitterUserId: userId,
      proposal,
    })
    return NextResponse.json({ change_request: changeRequest }, { status: 201 })
  } catch (error) {
    return handleApiError(error, 'Unable to create change request')
  }
}
