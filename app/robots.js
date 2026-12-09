const AI_PUBLIC_ALLOW = ['/', '/public', '/share/', '/settings/mcp/docs'];
const ADMIN_DISALLOW = ['/api/', '/admin/'];
const STANDARD_CRAWLERS = ['Googlebot', 'Bingbot', 'FacebookBot'];
const AI_CRAWLERS = [
  'ChatGPT-User',
  'anthropic-ai',
  'Claude-Web',
  'Google-Extended',
  'PerplexityBot',
  'cohere-ai',
  'meta-externalagent',
  'YouBot',
];
const BLOCKED_CRAWLERS = ['CCBot', 'Bytespider'];

export default function robots() {
  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'https://www.prompt-minder.com';

  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/api/', '/admin/', '/notifications/', '/sign-in/', '/sign-up/', '/_next/', '/private/'],
      },
      ...STANDARD_CRAWLERS.map((userAgent) => ({ userAgent, allow: '/', disallow: ADMIN_DISALLOW })),
      {
        userAgent: 'GPTBot',
        allow: AI_PUBLIC_ALLOW,
        disallow: ['/api/', '/admin/', '/sign-in/', '/sign-up/'],
      },
      ...AI_CRAWLERS.map((userAgent) => ({ userAgent, allow: AI_PUBLIC_ALLOW, disallow: ADMIN_DISALLOW })),
      ...BLOCKED_CRAWLERS.map((userAgent) => ({ userAgent, disallow: '/' })),
    ],
    host: baseUrl,
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
