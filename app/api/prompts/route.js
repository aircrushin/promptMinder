import { NextResponse } from 'next/server';
import { requireUserId, attachCreators } from '@/lib/auth.js';
import { resolveTeamContext } from '@/lib/team-request.js';
import { handleApiError } from '@/lib/handle-api-error.js';
import { or, and, ilike, desc, count as countFn, getTableColumns, isNotNull } from 'drizzle-orm';
import { prompts } from '@/drizzle/schema/index.js';
import { toSnakeCase } from '@/lib/case-utils.js';
import {
  buildPromptAccessScope, createChangeRequest, createPromptDirect, ensureLineage,
  isTeamApprovalEnabled, listPendingCountsByLineage, listSubscriptionsByLineageForUser,
} from '@/lib/prompt-workflow.js';

const summaryColumns = { ...getTableColumns(prompts), hasSkillPackage: isNotNull(prompts.skillPackage) };
delete summaryColumns.skillPackage;

async function resolveScope(request) {
  const userId = await requireUserId(request);
  const { teamId, db, teamService } = await resolveTeamContext(request, userId, { requireMembership: false, allowMissingTeam: true });
  if (teamId) await teamService.requireMembership(teamId, userId);
  return { userId, teamId, db };
}

export async function GET(request) {
  try {
    const { userId, teamId, db } = await resolveScope(request);
    const { searchParams } = new URL(request.url);
    const tag = searchParams.get('tag');
    const search = searchParams.get('search');
    const page = parseInt(searchParams.get('page') || '1', 10);
    const limit = parseInt(searchParams.get('limit') || '10', 10);

    const conditions = [buildPromptAccessScope({ teamId, userId })];
    if (tag) conditions.push(ilike(prompts.tags, `%${tag}%`));
    if (search) conditions.push(or(ilike(prompts.title, `%${search}%`), ilike(prompts.description, `%${search}%`)));
    const whereCondition = and(...conditions);

    const [dataResult, countResult] = await Promise.all([
      db.select(summaryColumns).from(prompts).where(whereCondition).orderBy(desc(prompts.createdAt)).limit(limit).offset((page - 1) * limit),
      db.select({ value: countFn() }).from(prompts).where(whereCondition),
    ]);

    let promptList = dataResult.map(toSnakeCase);
    const total = countResult[0]?.value || 0;

    if (teamId && promptList.length > 0) {
      const lineageIds = Array.from(new Set(promptList.map((item) => item.lineage_id).filter(Boolean)));
      const [pendingCountsMap, subscriptionSet] = await Promise.all([
        listPendingCountsByLineage(db, { teamId, lineageIds }),
        listSubscriptionsByLineageForUser(db, { teamId, lineageIds, userId }),
      ]);
      promptList = promptList.map((prompt) => {
        const pendingCount = pendingCountsMap.get(prompt.lineage_id) || 0;
        return { ...prompt, pending_count: pendingCount, has_pending_requests: pendingCount > 0, is_subscribed: subscriptionSet.has(prompt.lineage_id) };
      });
    } else {
      promptList = promptList.map((prompt) => ({ ...prompt, pending_count: 0, has_pending_requests: false, is_subscribed: false }));
    }

    promptList = await attachCreators(promptList);
    return NextResponse.json({ prompts: promptList, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return handleApiError(error, 'Unable to load prompts');
  }
}

export async function POST(request) {
  try {
    const { userId, teamId, db } = await resolveScope(request);
    const targetTeamId = teamId || null;
    const data = await request.json();
    if (!data?.title || !data?.content) return NextResponse.json({ error: 'title and content are required' }, { status: 400 });

    if (targetTeamId && (await isTeamApprovalEnabled(db, targetTeamId))) {
      const lineageId = await ensureLineage(db, { teamId: targetTeamId, title: data.title, userId });
      const changeRequest = await createChangeRequest(db, {
        teamId: targetTeamId, lineageId, requestType: 'create_prompt', submitterUserId: userId,
        proposal: {
          title: data.title, content: data.content, skill_package: data.skill_package,
          description: data.description || null, tags: data.tags || null, version: data.version || null, projectId: data.projectId || null,
        },
      });
      return NextResponse.json({ mode: 'approval_required', change_request: changeRequest }, { status: 201 });
    }

    return NextResponse.json(await createPromptDirect(db, { teamId: targetTeamId, userId, data }), { status: 201 });
  } catch (error) {
    return handleApiError(error, 'Unable to create prompt');
  }
}
