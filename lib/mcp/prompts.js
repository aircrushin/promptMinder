import { and, desc, eq, ilike, inArray, isNull, or } from 'drizzle-orm';
import { prompts } from '@/drizzle/schema/index.js';
import { ApiError } from '@/lib/api-error.js';
import { toSnakeCase } from '@/lib/case-utils.js';
import { db as defaultDb } from '@/lib/db.js';
import { TEAM_STATUSES, TeamService } from '@/lib/team-service.js';
import { MCP_DEFAULT_LIMIT, MCP_MAX_LIMIT } from './constants.js';
import { parsePromptQuery, rankPrompt, sanitizeLikeTerm } from './query.js';

const clampLimit = (limit) => {
  const parsed = Number.parseInt(limit, 10);
  return !Number.isFinite(parsed) || parsed <= 0 ? MCP_DEFAULT_LIMIT : Math.min(parsed, MCP_MAX_LIMIT);
};

const formatPromptSummary = (prompt) => ({
  id: prompt.id,
  title: prompt.title,
  description: prompt.description || '',
  tags: prompt.tags || '',
  version: prompt.version || null,
  team_id: prompt.team_id || null,
  updated_at: prompt.updated_at || null,
});

export const formatPromptDetail = (prompt) => ({ ...formatPromptSummary(prompt), content: prompt.content || '' });
export const isMcpPromptCreator = (prompt, userId) => prompt?.created_by === userId || prompt?.user_id === userId;
export const getMcpPromptMembership = (workspace, prompt) => (prompt?.team_id ? workspace.memberships.find((item) => item.team?.id === prompt.team_id) || null : null);

export function buildMcpPromptAccessScope({ userId, teamId = null, teamIds = [] }) {
  if (teamId) return eq(prompts.teamId, teamId);
  const personalScope = and(isNull(prompts.teamId), or(eq(prompts.createdBy, userId), eq(prompts.userId, userId)));
  return teamIds.length ? or(personalScope, inArray(prompts.teamId, teamIds)) : personalScope;
}

export async function resolveMcpWorkspace(db, userId, requestedTeamId) {
  const memberships = (await new TeamService(db).listTeamsForUser(userId)).filter((item) => item.status === TEAM_STATUSES.ACTIVE);
  if (!requestedTeamId) {
    return { mode: 'all', teamId: null, teamIds: memberships.filter((item) => !item.team?.is_personal).map((item) => item.team.id), memberships };
  }
  const membership = memberships.find((item) => item.team?.id === requestedTeamId);
  if (!membership) throw new ApiError(403, 'You are not a member of this team');
  if (membership.team?.is_personal) return { mode: 'personal', teamId: null, teamIds: [], memberships };
  return { mode: 'team', teamId: requestedTeamId, teamIds: [requestedTeamId], memberships };
}

export async function loadMcpPromptForAccess(userId, { id, teamId = null, db = defaultDb } = {}) {
  if (!id) throw new ApiError(400, 'Prompt id is required');
  const workspace = await resolveMcpWorkspace(db, userId, teamId || null);
  const [row] = await db.select({
    id: prompts.id, title: prompts.title, description: prompts.description, tags: prompts.tags, version: prompts.version,
    teamId: prompts.teamId, content: prompts.content, updatedAt: prompts.updatedAt, createdBy: prompts.createdBy,
    userId: prompts.userId, lineageId: prompts.lineageId, skillPackage: prompts.skillPackage, projectId: prompts.projectId,
  }).from(prompts).where(and(eq(prompts.id, id), buildMcpPromptAccessScope({ userId, teamId: workspace.teamId, teamIds: workspace.teamIds }))).limit(1);
  if (!row) throw new ApiError(404, 'Prompt not found');
  return { prompt: toSnakeCase(row), workspace };
}

function buildSearchCondition(parsed) {
  const conditions = [];
  const tag = sanitizeLikeTerm(parsed.tag);
  const search = sanitizeLikeTerm(parsed.search);
  if (tag) conditions.push(ilike(prompts.tags, `%${tag}%`));
  if (search) {
    const hyphenated = search.replace(/\s+/g, '-');
    conditions.push(or(ilike(prompts.title, `%${search}%`), ilike(prompts.title, `%${hyphenated}%`), ilike(prompts.description, `%${search}%`), ilike(prompts.tags, `%${search}%`)));
  }
  return conditions.length ? and(...conditions) : undefined;
}

export async function listMcpWorkspaces(userId, { db = defaultDb } = {}) {
  const workspace = await resolveMcpWorkspace(db, userId, null);
  return {
    default_scope: 'all accessible workspaces',
    workspaces: [
      { id: null, name: 'Personal', is_personal: true, note: 'Omit team_id or pass the personal team id to use this workspace.' },
      ...workspace.memberships.filter((item) => !item.team?.is_personal).map((item) => ({
        id: item.team.id, name: item.team.name, is_personal: false, role: item.role, description: item.team.description || '',
      })),
    ],
  };
}

export async function getMcpPrompt(userId, { id, teamId = null, db = defaultDb } = {}) {
  const { prompt } = await loadMcpPromptForAccess(userId, { id, teamId, db });
  return formatPromptDetail(prompt);
}

export async function searchMcpPrompts(userId, { query = '', teamId = null, limit = MCP_DEFAULT_LIMIT, db = defaultDb } = {}) {
  const parsed = parsePromptQuery(query);
  const workspace = await resolveMcpWorkspace(db, userId, teamId || parsed.teamId || null);
  const accessScope = buildMcpPromptAccessScope({ userId, teamId: workspace.teamId, teamIds: workspace.teamIds });

  if (parsed.id) {
    try {
      const prompt = await getMcpPrompt(userId, { id: parsed.id, teamId: workspace.mode === 'team' ? workspace.teamId : teamId, db });
      return { query: parsed, matches: [prompt], total: 1 };
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return { query: parsed, matches: [], total: 0 };
      throw error;
    }
  }

  const searchCondition = buildSearchCondition(parsed);
  const rows = await db.select({
    id: prompts.id, title: prompts.title, description: prompts.description, tags: prompts.tags,
    version: prompts.version, teamId: prompts.teamId, updatedAt: prompts.updatedAt,
  }).from(prompts).where(searchCondition ? and(accessScope, searchCondition) : accessScope)
    .orderBy(desc(prompts.updatedAt)).limit(Math.max(clampLimit(limit) * 3, 24));

  const matches = rows
    .map((row) => { const p = toSnakeCase(row); return { ...formatPromptSummary(p), score: rankPrompt(p, parsed) }; })
    .sort((a, b) => b.score - a.score || String(b.updated_at || '').localeCompare(String(a.updated_at || '')))
    .slice(0, clampLimit(limit));

  return {
    query: parsed,
    matches,
    total: matches.length,
    hint: matches.length
      ? 'Call get_prompt with an id to load the full prompt content.'
      : 'No prompts matched. Try a slash shortcut like /code-review, a tag like tag:writing, or a shorter phrase.',
  };
}

export async function resolveMcpPromptContent(userId, { query = '', teamId = null, db = defaultDb } = {}) {
  const result = await searchMcpPrompts(userId, { query, teamId, limit: 5, db });
  if (result.matches.length === 1) {
    const match = result.matches[0];
    return { mode: 'exact', prompt: match.content ? match : await getMcpPrompt(userId, { id: match.id, teamId, db }) };
  }
  return { mode: result.matches.length ? 'choices' : 'empty', ...result };
}
