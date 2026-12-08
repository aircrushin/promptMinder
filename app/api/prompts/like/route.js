import { NextResponse } from 'next/server';
import { db } from '@/lib/db.js';
import { auth } from '@clerk/nextjs/server';
import { eq, and, inArray, sql } from 'drizzle-orm';
import { publicPrompts, promptLikes } from '@/drizzle/schema/index.js';
import { CACHE_TAGS, safeRevalidateTag } from '@/lib/cache-utils.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const NO_STORE = { headers: { 'Cache-Control': 'private, no-store' } };

export async function GET(request) {
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ likedIds: [] }, NO_STORE);
    const promptIds = [...new Set((new URL(request.url).searchParams.get('promptIds') || '').split(',').map((id) => id.trim()).filter((id) => UUID_REGEX.test(id)))].slice(0, 100);
    if (!promptIds.length) return NextResponse.json({ likedIds: [] }, NO_STORE);
    const rows = await db.select({ promptId: promptLikes.promptId }).from(promptLikes).where(and(eq(promptLikes.userId, userId), inArray(promptLikes.promptId, promptIds)));
    return NextResponse.json({ likedIds: rows.map((r) => r.promptId) }, NO_STORE);
  } catch (error) {
    console.error('Error loading liked prompts:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const { promptId } = await request.json();
    if (!promptId) return NextResponse.json({ error: 'Prompt ID is required' }, { status: 400 });
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const [inserted] = await db.insert(promptLikes).values({ promptId, userId }).onConflictDoNothing({ target: [promptLikes.promptId, promptLikes.userId] }).returning({ id: promptLikes.id });
    if (!inserted) return NextResponse.json({ success: true, message: 'Already liked', liked: true });
    const [result] = await db.update(publicPrompts).set({ likes: sql`${publicPrompts.likes} + 1`, updatedAt: new Date() }).where(eq(publicPrompts.id, promptId)).returning({ likes: publicPrompts.likes });
    safeRevalidateTag(CACHE_TAGS.PUBLIC_PROMPTS);
    return NextResponse.json({ success: true, liked: true, likes: result?.likes || 0 });
  } catch (error) {
    console.error('Error liking prompt:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const promptId = new URL(request.url).searchParams.get('promptId');
    if (!promptId) return NextResponse.json({ error: 'Prompt ID is required' }, { status: 400 });
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const [deleted] = await db.delete(promptLikes).where(and(eq(promptLikes.promptId, promptId), eq(promptLikes.userId, userId))).returning({ id: promptLikes.id });
    if (!deleted) {
      const [existing] = await db.select({ likes: publicPrompts.likes }).from(publicPrompts).where(eq(publicPrompts.id, promptId)).limit(1);
      return NextResponse.json({ success: true, liked: false, likes: existing?.likes || 0 });
    }
    const [result] = await db.update(publicPrompts).set({ likes: sql`GREATEST(${publicPrompts.likes} - 1, 0)`, updatedAt: new Date() }).where(eq(publicPrompts.id, promptId)).returning({ likes: publicPrompts.likes });
    safeRevalidateTag(CACHE_TAGS.PUBLIC_PROMPTS);
    return NextResponse.json({ success: true, liked: false, likes: result?.likes || 0 });
  } catch (error) {
    console.error('Error unliking prompt:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
