import { auth, clerkClient } from '@clerk/nextjs/server';
import { ApiError } from './api-error.js';
import { db } from './db.js';
import { cliTokens } from '@/drizzle/schema/index.js';
import { eq } from 'drizzle-orm';
import { authenticateCliToken, extractBearerToken } from './cli-token-auth.js';

export async function requireUserId(request) {
  const bearerToken = extractBearerToken(request);
  if (bearerToken) {
    const cliToken = await authenticateCliToken(db, bearerToken);
    if (!cliToken?.userId) throw new ApiError(401, 'Authentication required');
    await db.update(cliTokens).set({ lastUsedAt: new Date() }).where(eq(cliTokens.id, cliToken.id));
    return cliToken.userId;
  }
  const { userId } = await auth();
  if (!userId) throw new ApiError(401, 'Authentication required');
  return userId;
}

export async function getClerkClient() {
  return typeof clerkClient === 'function' ? await clerkClient() : clerkClient;
}

export function extractPrimaryEmail(user) {
  return user?.primaryEmailAddress?.emailAddress
    || user?.emailAddresses?.find((e) => e.id === user.primaryEmailAddressId)?.emailAddress
    || user?.emailAddresses?.[0]?.emailAddress
    || null;
}

export function unwrapClerkList(result) {
  return Array.isArray(result?.data) ? result.data : Array.isArray(result) ? result : [];
}

export async function attachCreators(items) {
  if (!items.length) return items;
  const userIds = Array.from(new Set(items.map((p) => p.created_by).filter(Boolean)));
  if (!userIds.length) return items;
  try {
    const clerk = await getClerkClient();
    if (!clerk?.users) return items;
    const users = unwrapClerkList(await clerk.users.getUserList({ userId: userIds, limit: userIds.length }));
    const userMap = new Map(users.map((u) => [u.id, {
      id: u.id, fullName: u.fullName, firstName: u.firstName, lastName: u.lastName,
      username: u.username, imageUrl: u.imageUrl, email: extractPrimaryEmail(u) || undefined,
    }]));
    return items.map((item) => ({ ...item, creator: userMap.get(item.created_by) || null }));
  } catch (error) {
    console.warn('Failed to fetch creator details:', error);
    return items;
  }
}
