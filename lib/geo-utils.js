const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL || 'https://www.prompt-minder.com';

const ORG_REF = { '@id': `${BASE_URL}/#organization` };

export function generateOrganizationSchema() {
  return {
    '@type': 'Organization',
    '@id': `${BASE_URL}/#organization`,
    name: 'Prompt Minder',
    url: BASE_URL,
    logo: { '@type': 'ImageObject', url: `${BASE_URL}/logo.svg`, width: 512, height: 512 },
    description: '专业的AI提示词管理平台，支持版本控制、团队协作、智能分类等功能',
    foundingDate: '2024',
    sameAs: [],
    contactPoint: { '@type': 'ContactPoint', email: 'ultrav0229@gmail.com', contactType: 'customer service' },
  };
}

export function generateWebSiteSchema() {
  return {
    '@type': 'WebSite',
    '@id': `${BASE_URL}/#website`,
    name: 'Prompt Minder',
    url: BASE_URL,
    description: '专业的AI提示词管理平台',
    publisher: ORG_REF,
    potentialAction: [{
      '@type': 'SearchAction',
      target: { '@type': 'EntryPoint', urlTemplate: `${BASE_URL}/public?search={search_term_string}` },
      'query-input': 'required name=search_term_string',
    }],
    inLanguage: ['zh-CN', 'en'],
  };
}

export function generateSoftwareApplicationSchema() {
  return {
    '@type': 'SoftwareApplication',
    '@id': `${BASE_URL}/#software`,
    name: 'Prompt Minder',
    applicationCategory: 'ProductivityApplication',
    operatingSystem: 'Web',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD', availability: 'https://schema.org/InStock' },
    description: '为AI从业者打造的提示词管理工具，支持版本控制、团队协作、智能分类等功能',
    featureList: [
      '智能分类管理 - 通过标签、项目等多种方式组织提示词',
      '版本控制 - 记录每次修改历史，随时回溯查看或还原',
      '团队协作 - 支持多人协作，细粒度的权限控制',
      'AI模型支持 - 支持任何兼容OpenAI接口的模型',
      '数据安全 - 企业级数据加密，可选择私有部署',
      '提示词优化 - 一键生成高质量提示词',
    ],
    aggregateRating: { '@type': 'AggregateRating', ratingValue: '4.8', ratingCount: '2300', bestRating: '5', worstRating: '1' },
  };
}

export function generateFAQPageSchema(faqs, language = 'zh') {
  return {
    '@type': 'FAQPage',
    '@id': `${BASE_URL}/#faq`,
    mainEntity: faqs.map((faq, index) => ({
      '@type': 'Question',
      '@id': `${BASE_URL}/#faq-${index}`,
      name: faq.question,
      acceptedAnswer: { '@type': 'Answer', text: faq.answer },
    })),
    inLanguage: language === 'zh' ? 'zh-CN' : 'en',
  };
}

export function generateBreadcrumbSchema(items) {
  return {
    '@type': 'BreadcrumbList',
    '@id': `${BASE_URL}/#breadcrumb`,
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: item.url ? `${BASE_URL}${item.url}` : undefined,
    })),
  };
}

function detectLanguage(text) {
  if (!text) return 'zh-CN';
  return ((text.match(/[\u4e00-\u9fa5]/g) || []).length / text.length) > 0.1 ? 'zh-CN' : 'en';
}

export function generatePromptSchema(prompt) {
  const promptUrl = `${BASE_URL}/share/${prompt.id}`;
  return {
    '@type': 'CreativeWork',
    '@id': promptUrl,
    name: prompt.title,
    description: prompt.description || `AI提示词：${prompt.title}`,
    text: prompt.content,
    dateCreated: prompt.created_at,
    dateModified: prompt.updated_at || prompt.created_at,
    author: { '@type': 'Person', name: 'Prompt Minder User' },
    publisher: ORG_REF,
    url: promptUrl,
    keywords: Array.isArray(prompt.tags) ? prompt.tags.join(', ') : prompt.tags,
    inLanguage: detectLanguage(prompt.content),
    isAccessibleForFree: true,
    license: 'https://creativecommons.org/licenses/by/4.0/',
    learningResourceType: 'AI Prompt',
    educationalUse: ['instruction', 'reference'],
  };
}

export function generatePromptListSchema(prompts, { name = 'AI提示词合集', description = '精选的AI提示词集合', url = '/public' } = {}) {
  return {
    '@type': 'ItemList',
    '@id': `${BASE_URL}${url}#list`,
    name,
    description,
    numberOfItems: prompts.length,
    itemListElement: prompts.slice(0, 50).map((prompt, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: prompt.title || prompt.role,
      description: prompt.description || prompt.content?.substring(0, 160),
      url: prompt.id ? `${BASE_URL}/share/${prompt.id}` : undefined,
    })),
  };
}

export function generateWebPageSchema({ name, description, url, type = 'WebPage', datePublished, dateModified }) {
  return {
    '@type': type,
    '@id': `${BASE_URL}${url}`,
    name,
    description,
    url: `${BASE_URL}${url}`,
    isPartOf: { '@id': `${BASE_URL}/#website` },
    publisher: ORG_REF,
    datePublished,
    dateModified: dateModified || datePublished,
    inLanguage: ['zh-CN', 'en'],
  };
}

export function generateSchemaGraph(schemas) {
  return { '@context': 'https://schema.org', '@graph': schemas };
}

export function generateGEODescription(content, { maxLength = 160, prefix = '', suffix = '' } = {}) {
  let description = prefix ? `${prefix} ` : '';
  if (!content) return description.trim();
  const clean = content.replace(/\s+/g, ' ').replace(/[#*_`]/g, '').trim();
  const available = maxLength - description.length - (suffix ? suffix.length + 1 : 0);
  description += clean.substring(0, available);
  return suffix ? `${description} ${suffix}` : description;
}

const BASE_KEYWORDS = ['AI提示词', 'Prompt', 'ChatGPT', 'Claude', 'AI助手', '提示词模板', 'prompt engineering'];

export function generateGEOKeywords(prompt) {
  const tags = Array.isArray(prompt.tags) ? prompt.tags : (prompt.tags ? prompt.tags.split(',') : []);
  return [...new Set([...tags, ...BASE_KEYWORDS])];
}

export function generateAISummary(content) {
  if (!content) return '';
  const summary = content.split(/\n{2,}/).filter(Boolean).slice(0, 3).map((s) => s.trim()).join(' ');
  return summary.length > 300 ? `${summary.substring(0, 300)}...` : summary;
}

const geoUtils = {
  generateOrganizationSchema, generateWebSiteSchema, generateSoftwareApplicationSchema,
  generateFAQPageSchema, generateBreadcrumbSchema, generatePromptSchema, generatePromptListSchema,
  generateWebPageSchema, generateSchemaGraph, generateGEODescription, generateGEOKeywords, generateAISummary,
};
export default geoUtils;
