import { NextResponse } from 'next/server';
import { db } from '@/lib/db.js';
import { TeamService } from '@/lib/team-service.js';
import { handleApiError } from '@/lib/handle-api-error.js';
import { requireUserId, getClerkClient, extractPrimaryEmail, unwrapClerkList } from '@/lib/auth.js';
import { eq, asc } from 'drizzle-orm';
import { teamMembers } from '@/drizzle/schema/index.js';
import { toSnakeCase } from '@/lib/case-utils.js';

async function getTeamId(paramsPromise) {
  const { teamId } = await paramsPromise;
  if (!teamId) throw new Error('Team id missing in route params');
  return teamId;
}

const toProfile = (user, fallbackId) => {
  if (!user) return { displayName: fallbackId, email: null };
  const email = extractPrimaryEmail(user);
  return { displayName: user.fullName || user.username || email || user.id || fallbackId, email };
};

export async function GET(_request, { params }) {
  try {
    const teamId = await getTeamId(params);
    const userId = await requireUserId();
    const teamService = new TeamService(db);
    await teamService.requireMembership(teamId, userId);
    const team = await teamService.getTeam(teamId);

    const memberRows = await db.select({
      userId: teamMembers.userId, email: teamMembers.email, role: teamMembers.role, status: teamMembers.status,
      invitedAt: teamMembers.invitedAt, joinedAt: teamMembers.joinedAt, leftAt: teamMembers.leftAt,
      createdAt: teamMembers.createdAt, updatedAt: teamMembers.updatedAt,
    }).from(teamMembers).where(eq(teamMembers.teamId, teamId)).orderBy(asc(teamMembers.createdAt));
    const members = memberRows.map(toSnakeCase);

    const uniqueUserIds = Array.from(new Set([...members.map((m) => m.user_id), team.owner_id].filter(Boolean)));
    const profileMap = new Map();
    if (uniqueUserIds.length > 0) {
      let clerk;
      try { clerk = await getClerkClient(); } catch (e) { console.warn(`[teams/${teamId}] Failed to initialize Clerk client, falling back to basic info`, e); }
      if (!clerk?.users) {
        uniqueUserIds.forEach((id) => profileMap.set(id, { displayName: id, email: null }));
      } else {
        try {
          unwrapClerkList(await clerk.users.getUserList({ userId: uniqueUserIds, limit: uniqueUserIds.length }))
            .forEach((u) => u && profileMap.set(u.id, toProfile(u, u.id)));
          if (uniqueUserIds.some((id) => !profileMap.has(id))) throw new Error('Incomplete batch fetch');
        } catch (fetchError) {
          console.error(`[teams/${teamId}] failed to load batch users`, fetchError);
          await Promise.all(uniqueUserIds.filter((id) => !profileMap.has(id)).map(async (id) => {
            try { profileMap.set(id, toProfile(await clerk.users.getUser(id), id)); }
            catch (e) { console.error(`[teams/${teamId}] failed to load user ${id}`, e); profileMap.set(id, { displayName: id, email: null }); }
          }));
        }
      }
    }

    const enrichedMembers = members.map((member) => {
      const profile = member.user_id ? profileMap.get(member.user_id) : null;
      return { ...member, display_name: profile?.displayName || member.email || member.user_id || '未知成员', primary_email: profile?.email || member.email || null };
    });
    const ownerDisplayName = (team.owner_id && profileMap.get(team.owner_id)?.displayName)
      || enrichedMembers.find((m) => m.role === 'owner')?.display_name
      || team.owner_id;

    return NextResponse.json({ team: { ...team, owner_display_name: ownerDisplayName }, members: enrichedMembers });
  } catch (error) {
    return handleApiError(error, 'Unable to load team details');
  }
}

export async function PATCH(request, { params }) {
  try {
    const teamId = await getTeamId(params);
    const userId = await requireUserId();
    const payload = await request.json();
    const team = await new TeamService(db).updateTeam(teamId, { name: payload.name, description: payload.description, avatar_url: payload.avatarUrl }, userId);
    return NextResponse.json({ team });
  } catch (error) {
    return handleApiError(error, 'Unable to update team');
  }
}

export async function DELETE(_request, { params }) {
  try {
    const teamId = await getTeamId(params);
    const userId = await requireUserId();
    await new TeamService(db).deleteTeam(teamId, userId);
    return NextResponse.json({ success: true });
  } catch (error) {
    return handleApiError(error, 'Unable to delete team');
  }
}
