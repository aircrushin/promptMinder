import { NextResponse } from 'next/server';
import { db } from '@/lib/db.js';
import { requireUserId } from '@/lib/auth.js';
import { resolveTeamContext } from '@/lib/team-request.js';
import { handleApiError } from '@/lib/handle-api-error.js';
import { ApiError } from '@/lib/api-error.js';
import { eq, asc, and, inArray, or, ilike, isNull } from 'drizzle-orm';
import { tags, prompts } from '@/drizzle/schema/index.js';
import { toSnakeCase } from '@/lib/case-utils.js';
import { listPublicTagsCached } from '@/lib/public-catalog.js';

const assertTagName = (name) => { if (typeof name !== 'string' || !name.trim()) throw new ApiError(400, 'Tag name is required'); };
const parseTags = (v) => (typeof v === 'string' && v.trim() ? v.split(',').map((s) => s.trim()).filter(Boolean) : []);
const dedupeTags = (list) => { const seen = new Set(); return list.filter((t) => { const k = t.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }); };
const promptScope = ({ teamId, userId }) => (teamId ? eq(prompts.teamId, teamId) : and(isNull(prompts.teamId), or(eq(prompts.createdBy, userId), eq(prompts.userId, userId))));

async function resolveTagContext(request) {
  const userId = await requireUserId(request);
  const { teamId, teamService } = await resolveTeamContext(request, userId, { requireMembership: false, allowMissingTeam: true });
  if (teamId) await teamService.requireMembership(teamId, userId);
  return { userId, teamId, teamService };
}

async function updatePromptTags(scopeCondition, matchNames, transform, emptyValue = '') {
  const likes = matchNames.map((n) => ilike(prompts.tags, `%${n}%`));
  const rows = await db.select({ id: prompts.id, tags: prompts.tags }).from(prompts).where(and(scopeCondition, likes.length === 1 ? likes[0] : or(...likes)));
  for (const row of rows) {
    const cur = parseTags(row.tags);
    if (!cur.length) continue;
    const next = transform(cur);
    if (cur.length === next.length && cur.every((v, i) => v === next[i])) continue;
    await db.update(prompts).set({ tags: next.length ? next.join(',') : emptyValue, updatedAt: new Date() }).where(eq(prompts.id, row.id));
  }
}

async function removeTagNamesFromPrompts(scopeCondition, names) {
  const normalized = names.map((n) => (typeof n === 'string' ? n.trim().toLowerCase() : '')).filter(Boolean);
  if (!normalized.length) return;
  const removeSet = new Set(normalized);
  await updatePromptTags(scopeCondition, normalized, (cur) => cur.filter((t) => !removeSet.has(t.toLowerCase())), null);
}

async function loadAuthorizedSingleTag({ tagId, userId, requestedTeamId, teamService }) {
  const [tag] = await db.select().from(tags).where(eq(tags.id, tagId)).limit(1);
  if (!tag) throw new ApiError(404, 'Tag not found');
  if (tag.teamId) {
    if (requestedTeamId && requestedTeamId !== tag.teamId) throw new ApiError(403, 'You do not have permission to modify this tag');
    await teamService.requireMembership(tag.teamId, userId);
    return { tag, scopeTeamId: tag.teamId };
  }
  if (tag.userId !== userId) throw new ApiError(403, 'You do not have permission to modify this tag');
  return { tag, scopeTeamId: null };
}

export async function GET(request) {
  try {
    const { userId, teamId } = await resolveTagContext(request);
    const includePublic = new URL(request.url).searchParams.get('includePublic') !== 'false';
    const scopedRows = await db.select().from(tags).where(teamId ? eq(tags.teamId, teamId) : eq(tags.userId, userId)).orderBy(asc(tags.name));
    const publicRows = includePublic ? await listPublicTagsCached({ activeOnly: true }) : [];
    return NextResponse.json({ team: teamId ? scopedRows.map(toSnakeCase) : [], personal: teamId ? [] : scopedRows.map(toSnakeCase), public: publicRows });
  } catch (error) {
    return handleApiError(error, 'Unable to fetch tags', 'TAG_FETCH_FAILED');
  }
}

export async function POST(request) {
  try {
    const { userId, teamId } = await resolveTagContext(request);
    const { name, scope } = await request.json();
    assertTagName(name);
    if (scope === 'team' && !teamId) throw new ApiError(400, 'Team ID is required for team tags');
    const inTeam = scope === 'team' || Boolean(teamId);
    const [created] = await db.insert(tags).values({ name: name.trim(), teamId: inTeam ? teamId : null, userId: inTeam ? null : userId, createdBy: userId }).returning();
    return NextResponse.json(toSnakeCase(created), { status: 201 });
  } catch (error) {
    return handleApiError(error, 'Unable to create tag', 'TAG_CREATE_FAILED');
  }
}

export async function DELETE(request) {
  try {
    const { userId, teamId: requestedTeamId, teamService } = await resolveTagContext(request);
    const { searchParams } = new URL(request.url);
    const tagId = searchParams.get('id');
    const idsParam = searchParams.get('ids');
    if (idsParam) {
      const ids = idsParam.split(',').map((id) => id.trim()).filter(Boolean);
      if (!ids.length) throw new ApiError(400, 'Tag IDs are required');
      const rows = await db.select().from(tags).where(inArray(tags.id, ids));
      const existingIds = new Set(rows.map((t) => t.id));
      if (ids.some((id) => !existingIds.has(id))) throw new ApiError(404, 'Some tags do not exist');
      if (rows.some((t) => (requestedTeamId ? t.teamId !== requestedTeamId : t.userId !== userId || Boolean(t.teamId)))) {
        throw new ApiError(403, 'Some tags do not exist or cannot be deleted');
      }
      await removeTagNamesFromPrompts(promptScope({ teamId: requestedTeamId, userId }), rows.map((t) => t.name));
      await db.delete(tags).where(and(requestedTeamId ? eq(tags.teamId, requestedTeamId) : eq(tags.userId, userId), inArray(tags.id, ids)));
      return NextResponse.json({ success: true, deletedCount: ids.length });
    }
    if (!tagId) throw new ApiError(400, 'Tag ID is required');
    const { tag, scopeTeamId } = await loadAuthorizedSingleTag({ tagId, userId, requestedTeamId, teamService });
    await removeTagNamesFromPrompts(promptScope({ teamId: scopeTeamId, userId }), [tag.name]);
    await db.delete(tags).where(eq(tags.id, tagId));
    return NextResponse.json({ success: true });
  } catch (error) {
    return handleApiError(error, 'Unable to delete tag', 'TAG_DELETE_FAILED');
  }
}

export async function PATCH(request) {
  try {
    const { userId, teamId: requestedTeamId, teamService } = await resolveTagContext(request);
    const tagId = new URL(request.url).searchParams.get('id');
    const { name } = await request.json();
    if (!tagId) throw new ApiError(400, 'Tag ID is required');
    assertTagName(name);
    const { tag, scopeTeamId } = await loadAuthorizedSingleTag({ tagId, userId, requestedTeamId, teamService });
    const nextName = name.trim();
    const [updated] = await db.update(tags).set({ name: nextName, updatedAt: new Date() }).where(eq(tags.id, tagId)).returning();
    if (tag.name !== nextName) {
      const oldLower = tag.name.toLowerCase();
      await updatePromptTags(promptScope({ teamId: scopeTeamId, userId }), [tag.name], (cur) => dedupeTags(cur.map((t) => (t.toLowerCase() === oldLower ? nextName : t))));
    }
    return NextResponse.json(toSnakeCase(updated));
  } catch (error) {
    return handleApiError(error, 'Unable to update tag', 'TAG_UPDATE_FAILED');
  }
}
