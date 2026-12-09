import { NextResponse } from 'next/server';
import { requireUserId } from '@/lib/auth.js';
import { resolveTeamContext } from '@/lib/team-request.js';
import { handleApiError } from '@/lib/handle-api-error.js';
import { eq, and } from 'drizzle-orm';
import { prompts } from '@/drizzle/schema/index.js';
import { buildPromptAccessScope, createChangeRequest, createPromptDirect, ensureLineage, isTeamApprovalEnabled } from '@/lib/prompt-workflow.js';

export async function POST(request) {
  try {
    const userId = await requireUserId(request);
    const { teamId, db, teamService } = await resolveTeamContext(request, userId, { requireMembership: false, allowMissingTeam: true });
    const targetTeamId = teamId || null;
    if (targetTeamId) await teamService.requireMembership(targetTeamId, userId);

    const { sourceId, promptData } = await request.json();
    if (!sourceId && !promptData) return NextResponse.json({ error: 'Invalid request: Missing sourceId or promptData' }, { status: 400 });

    let dataToCopy;
    if (promptData) {
      dataToCopy = { title: promptData.role, content: promptData.prompt, description: `${promptData.category}`, tags: promptData.category || null, coverImg: null };
    } else {
      let [source] = await db.select().from(prompts).where(and(eq(prompts.id, sourceId), buildPromptAccessScope({ teamId, userId }))).limit(1);
      if (!source) {
        const [pub] = await db.select().from(prompts).where(and(eq(prompts.id, sourceId), eq(prompts.isPublic, true))).limit(1);
        if (!pub) return NextResponse.json({ error: 'Prompt not found or unavailable' }, { status: 404 });
        if (pub.userId === userId) return NextResponse.json({ error: 'Cannot copy your own public prompt' }, { status: 400 });
        source = pub;
      }
      dataToCopy = { title: source.title, content: source.content, skill_package: source.skillPackage, description: source.description, tags: source.tags, coverImg: source.coverImg, projectId: source.projectId };
    }

    const baseData = {
      title: dataToCopy.title, content: dataToCopy.content, skill_package: dataToCopy.skill_package,
      description: dataToCopy.description || null, tags: dataToCopy.tags || null, version: '1.0.0', projectId: dataToCopy.projectId || null,
    };
    if (targetTeamId && (await isTeamApprovalEnabled(db, targetTeamId))) {
      const lineageId = await ensureLineage(db, { teamId: targetTeamId, title: dataToCopy.title, userId });
      const changeRequest = await createChangeRequest(db, { teamId: targetTeamId, lineageId, requestType: 'create_prompt', submitterUserId: userId, proposal: baseData });
      return NextResponse.json({ mode: 'approval_required', change_request: changeRequest }, { status: 201 });
    }

    const prompt = await createPromptDirect(db, { teamId: targetTeamId, userId, data: { ...baseData, description: dataToCopy.description, tags: dataToCopy.tags, is_public: false, cover_img: dataToCopy.coverImg } });
    return NextResponse.json({ message: 'Prompt copied successfully', prompt });
  } catch (error) {
    return handleApiError(error, 'Unable to copy prompt');
  }
}
