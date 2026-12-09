import { NextResponse } from 'next/server';
import { db } from '@/lib/db.js';
import { TeamService, TEAM_STATUSES } from '@/lib/team-service.js';
import { handleApiError } from '@/lib/handle-api-error.js';
import { requireUserId, getClerkClient } from '@/lib/auth.js';

async function resolveParams(paramsPromise, actorUserId = null) {
  const { teamId, userId: rawUserId } = await paramsPromise;
  if (!teamId || !rawUserId) throw new Error('Missing team or user identifier in route params');
  return { teamId, memberUserId: rawUserId === 'me' && actorUserId ? actorUserId : rawUserId };
}

export async function PATCH(request, { params }) {
  try {
    const actorUserId = await requireUserId();
    const { teamId, memberUserId } = await resolveParams(params, actorUserId);
    const body = await request.json();
    const teamService = new TeamService(db);
    let membership;
    if (memberUserId === actorUserId && body?.status === TEAM_STATUSES.ACTIVE) {
      let clerk;
      try { clerk = await getClerkClient(); } catch (e) { console.error('[team-members/update] Failed to initialize Clerk client', e); }
      if (!clerk?.users) return NextResponse.json({ error: '用户服务暂时不可用' }, { status: 503 });
      const actorUser = await clerk.users.getUser(actorUserId);
      membership = await teamService.acceptInvite(teamId, actorUserId, actorUser?.primaryEmailAddress?.emailAddress || null);
    } else {
      membership = await teamService.updateMember(teamId, memberUserId, actorUserId, { role: body?.role, status: body?.status });
    }
    return NextResponse.json({ membership });
  } catch (error) {
    return handleApiError(error, 'Unable to update team member');
  }
}

export async function DELETE(_request, { params }) {
  try {
    const actorUserId = await requireUserId();
    const { teamId, memberUserId } = await resolveParams(params, actorUserId);
    const membership = await new TeamService(db).removeMember(teamId, memberUserId, actorUserId);
    return NextResponse.json({ membership });
  } catch (error) {
    return handleApiError(error, 'Unable to remove team member');
  }
}
