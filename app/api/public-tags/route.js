import { NextResponse } from 'next/server';
import { db } from '@/lib/db.js';
import { requireAdmin } from '@/lib/admin-auth.js';
import { eq } from 'drizzle-orm';
import { publicTags } from '@/drizzle/schema/index.js';
import { toSnakeCase } from '@/lib/case-utils.js';
import { listPublicTagsCached } from '@/lib/public-catalog.js';
import { CACHE_TAGS, safeRevalidateTag } from '@/lib/cache-utils.js';

const tagError = (action, error) => {
  console.error(`Error ${action} public tag:`, error);
  return NextResponse.json(
    { error: error.message?.includes('unique constraint') ? '标签名称已存在' : error.message },
    { status: error.message?.includes('unique constraint') ? 409 : 500 }
  );
};

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const tags = await listPublicTagsCached({ category: searchParams.get('category') || '', activeOnly: searchParams.get('active') !== 'false' });
    return NextResponse.json(tags, { headers: { 'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400' } });
  } catch (error) {
    console.error('Error fetching public tags:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const userId = requireAdmin(request);
    const { name, description, category, sortOrder } = await request.json();
    if (!name?.trim()) return NextResponse.json({ error: '标签名称不能为空' }, { status: 400 });
    const [created] = await db.insert(publicTags).values({ name: name.trim(), description: description || null, category: category || 'general', sortOrder: sortOrder || 0, createdBy: userId }).returning();
    safeRevalidateTag(CACHE_TAGS.PUBLIC_TAGS);
    return NextResponse.json(toSnakeCase(created), { status: 201 });
  } catch (error) {
    return tagError('creating', error);
  }
}

export async function PATCH(request) {
  try {
    requireAdmin(request);
    const tagId = new URL(request.url).searchParams.get('id');
    if (!tagId) return NextResponse.json({ error: '未提供标签ID' }, { status: 400 });
    const { name, description, category, sortOrder, isActive } = await request.json();
    const updateData = { updatedAt: new Date() };
    if (name !== undefined) updateData.name = name.trim();
    if (description !== undefined) updateData.description = description;
    if (category !== undefined) updateData.category = category;
    if (sortOrder !== undefined) updateData.sortOrder = sortOrder;
    if (isActive !== undefined) updateData.isActive = isActive;
    const [updated] = await db.update(publicTags).set(updateData).where(eq(publicTags.id, tagId)).returning();
    if (!updated) return NextResponse.json({ error: '标签不存在' }, { status: 404 });
    safeRevalidateTag(CACHE_TAGS.PUBLIC_TAGS);
    return NextResponse.json(toSnakeCase(updated));
  } catch (error) {
    return tagError('updating', error);
  }
}

export async function DELETE(request) {
  try {
    requireAdmin(request);
    const tagId = new URL(request.url).searchParams.get('id');
    if (!tagId) return NextResponse.json({ error: '未提供标签ID' }, { status: 400 });
    const [deleted] = await db.delete(publicTags).where(eq(publicTags.id, tagId)).returning();
    if (!deleted) return NextResponse.json({ error: '标签不存在' }, { status: 404 });
    safeRevalidateTag(CACHE_TAGS.PUBLIC_TAGS);
    return NextResponse.json({ success: true });
  } catch (error) {
    return tagError('deleting', error);
  }
}
