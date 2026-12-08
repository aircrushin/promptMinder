import { NextResponse } from 'next/server';
import { requireUserId, attachCreators } from '@/lib/auth.js';
import { db } from '@/lib/db.js';
import { handleApiError } from '@/lib/handle-api-error.js';
import { resolveTeamContext } from '@/lib/team-request.js';
import { eq, and, desc, inArray, count as countFn } from 'drizzle-orm';
import { favorites, prompts } from '@/drizzle/schema/index.js';
import { toSnakeCase } from '@/lib/case-utils.js';
import { buildPromptAccessScope } from '@/lib/prompt-workflow.js';

export async function GET(request) {
  try {
    const userId = await requireUserId();
    const { teamId, db: reqDb, teamService } = await resolveTeamContext(request, userId, { requireMembership: false, allowMissingTeam: true });
    if (teamId) await teamService.requireMembership(teamId, userId);

    const { searchParams } = new URL(request.url);
    const page = parseInt(searchParams.get('page') || '1', 10);
    const limit = parseInt(searchParams.get('limit') || '20', 10);
    const whereCond = and(eq(favorites.userId, userId), buildPromptAccessScope({ teamId, userId }));

    const [favRows, countResult] = await Promise.all([
      reqDb.select({ promptId: favorites.promptId }).from(favorites).innerJoin(prompts, eq(favorites.promptId, prompts.id)).where(whereCond).orderBy(desc(favorites.createdAt)).limit(limit).offset((page - 1) * limit),
      reqDb.select({ value: countFn() }).from(favorites).innerJoin(prompts, eq(favorites.promptId, prompts.id)).where(whereCond),
    ]);
    const total = countResult[0]?.value || 0;
    if (!favRows.length) return NextResponse.json({ prompts: [], pagination: { page, limit, total: 0, totalPages: 0 } });

    const promptIds = favRows.map((f) => f.promptId);
    const promptRows = await reqDb.select().from(prompts).where(inArray(prompts.id, promptIds));
    const promptMap = new Map(promptRows.map((p) => [p.id, toSnakeCase(p)]));
    const orderedPrompts = await attachCreators(promptIds.map((id) => promptMap.get(id)).filter(Boolean));

    return NextResponse.json({ prompts: orderedPrompts, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } });
  } catch (error) {
    return handleApiError(error, 'Unable to load favorites');
  }
}

export async function POST(request) {
  try {
    const userId = await requireUserId();
    const { promptId } = await request.json();
    if (!promptId) return NextResponse.json({ error: 'promptId is required' }, { status: 400 });

    const [promptRow] = await db.select({ id: prompts.id }).from(prompts).where(eq(prompts.id, promptId)).limit(1);
    if (!promptRow) return NextResponse.json({ error: 'Prompt not found' }, { status: 404 });

    const [existing] = await db.select({ id: favorites.id }).from(favorites).where(and(eq(favorites.userId, userId), eq(favorites.promptId, promptId))).limit(1);
    if (existing) return NextResponse.json({ favorited: true, message: 'Already favorited' });

    await db.insert(favorites).values({ userId, promptId });
    return NextResponse.json({ favorited: true }, { status: 201 });
  } catch (error) {
    return handleApiError(error, 'Unable to add favorite');
  }
}

export async function DELETE(request) {
  try {
    const userId = await requireUserId();
    const promptId = new URL(request.url).searchParams.get('promptId');
    if (!promptId) return NextResponse.json({ error: 'promptId is required' }, { status: 400 });
    await db.delete(favorites).where(and(eq(favorites.userId, userId), eq(favorites.promptId, promptId)));
    return NextResponse.json({ favorited: false });
  } catch (error) {
    return handleApiError(error, 'Unable to remove favorite');
  }
}
