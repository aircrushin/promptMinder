import { desc, eq } from 'drizzle-orm';
import { unstable_cache } from 'next/cache';
import { prompts } from '@/drizzle/schema/index.js';
import { db } from '@/lib/db.js';
import { CACHE_TAGS } from '@/lib/cache-utils.js';
import { withPublicReadCache } from '@/lib/public-read-cache.js';
import { PREMIUM_COLLECTION } from '@/lib/premium-skills-data.js';

/**
 * Sitemap 配置
 * 针对搜索引擎和AI搜索引擎（GEO）优化
 * 
 * 优先级说明：
 * - 1.0: 最重要的页面（首页）
 * - 0.9: 核心功能页面（公开提示词库）
 * - 0.8: 重要功能页面（工具页面）
 * - 0.7: 动态内容页面（分享的提示词）
 * - 0.6: 次要页面（法律页面）
 * - 0.5: 认证页面
 */

const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL || 'https://www.prompt-minder.com';
const SITEMAP_REVALIDATE_SECONDS = 86400;

const getCachedSharedPromptsForSitemap = unstable_cache(
  async () => {
    const sharedPrompts = await db
      .select({
        id: prompts.id,
        createdAt: prompts.createdAt,
        updatedAt: prompts.updatedAt,
      })
      .from(prompts)
      .where(eq(prompts.isPublic, true))
      .orderBy(desc(prompts.updatedAt))
      .limit(500);

    return sharedPrompts.map((prompt) => {
      const updatedDate = prompt.updatedAt || prompt.createdAt;
      const updatedAt =
        updatedDate instanceof Date
          ? updatedDate.toISOString()
          : updatedDate
            ? String(updatedDate)
            : null;

      return {
        id: prompt.id,
        updatedAt,
      };
    });
  },
  ['sitemap-shared-prompts'],
  {
    revalidate: SITEMAP_REVALIDATE_SECONDS,
    tags: [CACHE_TAGS.SHARED_PROMPTS],
  }
);

async function getSharedPromptsForSitemap() {
  return withPublicReadCache({
    key: 'sitemap-shared-prompts',
    tags: [CACHE_TAGS.SHARED_PROMPTS],
    ttlSeconds: SITEMAP_REVALIDATE_SECONDS,
    staleSeconds: 7 * 24 * 3600,
    load: () => getCachedSharedPromptsForSitemap(),
  });
}

export default async function sitemap() {
  // 静态路由配置 - 带优先级和更新频率
  // Omit lastModified on static routes so crawlers do not treat every request as a content change.
  const staticRoutes = [
    // 核心页面 - 高优先级
    {
      url: `${BASE_URL}/`,
      changeFrequency: 'daily',
      priority: 1.0,
    },
    {
      url: `${BASE_URL}/public`,
      changeFrequency: 'daily',
      priority: 0.9,
    },
    {
      url: `${BASE_URL}/skills`,
      changeFrequency: 'daily',
      priority: 0.9,
    },
    ...PREMIUM_COLLECTION.skills.map((skill) => ({
      url: `${BASE_URL}/skills/premium/${skill.slug}`,
      changeFrequency: 'weekly',
      priority: 0.8,
    })),
    {
      url: `${BASE_URL}/settings/mcp/docs`,
      changeFrequency: 'weekly',
      priority: 0.8,
    },
    {
      url: `${BASE_URL}/prompts`,
      changeFrequency: 'daily',
      priority: 0.8,
    },
    {
      url: `${BASE_URL}/playground`,
      changeFrequency: 'weekly',
      priority: 0.8,
    },
    // 功能页面
    {
      url: `${BASE_URL}/tags`,
      changeFrequency: 'weekly',
      priority: 0.6,
    },
    {
      url: `${BASE_URL}/teams`,
      changeFrequency: 'weekly',
      priority: 0.6,
    },
    // 法律页面
    {
      url: `${BASE_URL}/privacy`,
      changeFrequency: 'monthly',
      priority: 0.4,
    },
    {
      url: `${BASE_URL}/terms`,
      changeFrequency: 'monthly',
      priority: 0.4,
    },
    // 认证页面 - 较低优先级
    {
      url: `${BASE_URL}/sign-in`,
      changeFrequency: 'monthly',
      priority: 0.3,
    },
    {
      url: `${BASE_URL}/sign-up`,
      changeFrequency: 'monthly',
      priority: 0.3,
    },
  ];

  // 动态路由 - 已公开分享的提示词（与 /share/[id] 数据源保持一致，避免 404 穿透打库）
  const dynamicRoutes = [];

  try {
    const sharedPrompts = await getSharedPromptsForSitemap();

    for (const prompt of sharedPrompts) {
      const updatedMs = prompt.updatedAt ? Date.parse(prompt.updatedAt) : Number.NaN;
      const daysSinceUpdate = Number.isNaN(updatedMs)
        ? 30
        : Math.floor((Date.now() - updatedMs) / (1000 * 60 * 60 * 24));

      dynamicRoutes.push({
        url: `${BASE_URL}/share/${prompt.id}`,
        lastModified: prompt.updatedAt || undefined,
        changeFrequency: 'weekly',
        priority: daysSinceUpdate < 7 ? 0.8 : daysSinceUpdate < 30 ? 0.7 : 0.6,
      });
    }
  } catch (error) {
    // 静默处理错误，避免破坏sitemap生成
    console.error('Error fetching prompts for sitemap:', error.message);
  }

  // 按优先级排序（高优先级在前）
  const allRoutes = [...staticRoutes, ...dynamicRoutes].sort((a, b) => {
    return (b.priority || 0.5) - (a.priority || 0.5);
  });

  return allRoutes;
}

/**
 * Sitemap 配置
 * 支持多语言sitemap索引
 */
export const revalidate = 86400; // 24小时重新验证，减少定时唤醒数据库
