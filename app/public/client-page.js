'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import { useAuth } from '@clerk/nextjs';
import { PromptCard } from '@/components/prompt/PromptCard';
import { useLanguage } from '@/contexts/LanguageContext';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Search, X, ChevronUp, Plus, ChevronLeft, ChevronRight, Filter, Clock, Heart, Sparkles, TrendingUp } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogTrigger } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import Footer from '@/components/layout/Footer';
import { apiClient } from '@/lib/api-client';
import { generatePromptListSchema, generateBreadcrumbSchema, generateSchemaGraph } from '@/lib/geo-utils';

const EMPTY_CONTRIBUTE_FORM = { title: '', role: '', content: '', language: 'zh' };
const EMPTY_PAGINATION = { total: 0, totalPages: 0, currentPage: 1, pageSize: 20, hasNextPage: false, hasPreviousPage: false };
const PILL_ACTIVE = 'bg-primary text-primary-foreground';
const PILL_IDLE = 'bg-card text-muted-foreground border border-border hover:bg-accent hover:text-accent-foreground';

function buildPageList(current, totalPages) {
  const pages = [1];
  let start = Math.max(2, current - 1);
  let end = Math.min(totalPages - 1, current + 1);
  if (current <= 3) end = Math.min(totalPages - 1, 4);
  if (current >= totalPages - 2) start = Math.max(2, totalPages - 3);
  if (start > 2) pages.push('ellipsis-start');
  for (let i = start; i <= end; i++) pages.push(i);
  if (end < totalPages - 1) pages.push('ellipsis-end');
  if (totalPages > 1) pages.push(totalPages);
  return pages;
}

export default function PublicPromptsClient() {
  const { language, t } = useLanguage();
  const { isSignedIn } = useAuth();
  const { toast } = useToast();
  const [prompts, setPrompts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [isContributeOpen, setIsContributeOpen] = useState(false);
  const [contributeForm, setContributeForm] = useState(EMPTY_CONTRIBUTE_FORM);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [categories, setCategories] = useState([]);
  const categoriesLoadedRef = useRef(false);
  const [selectedCategory, setSelectedCategory] = useState('');
  const [sortBy, setSortBy] = useState('created_at');
  const [currentPage, setCurrentPage] = useState(1);
  const [pagination, setPagination] = useState(EMPTY_PAGINATION);

  const scrollToTop = () => window.scrollTo({ top: 0, behavior: 'smooth' });

  useEffect(() => {
    const onScroll = () => setShowBackToTop((window.pageYOffset || document.documentElement.scrollTop) > 300);
    window.addEventListener('scroll', onScroll);
    window.scrollTo(0, 0);
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    categoriesLoadedRef.current = false;
    setCategories([]);
  }, [language]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        setError(null);
        const shouldLoadCategories = !categoriesLoadedRef.current;
        const params = new URLSearchParams({
          lang: language,
          page: String(currentPage),
          pageSize: '20',
          sortBy,
          sortOrder: 'desc',
          includeUserLikes: 'false',
          includeCategories: String(shouldLoadCategories),
        });
        if (selectedCategory) params.set('category', selectedCategory);

        const data = await apiClient.request(`/api/prompts/public?${params.toString()}`);
        if (cancelled) return;
        setPrompts(data.prompts || []);
        if (shouldLoadCategories && Array.isArray(data.categories)) {
          setCategories(data.categories);
          categoriesLoadedRef.current = true;
        }
        setPagination(data.pagination || EMPTY_PAGINATION);
        scrollToTop();
      } catch (err) {
        if (!cancelled) {
          console.error('Error fetching prompts:', err);
          setError(err.message);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [language, currentPage, selectedCategory, sortBy]);

  const promptIdsKey = useMemo(() => prompts.map((p) => p.id).join(','), [prompts]);
  useEffect(() => {
    if (!isSignedIn || !promptIdsKey) return;
    let cancelled = false;
    apiClient.request(`/api/prompts/like?promptIds=${encodeURIComponent(promptIdsKey)}`)
      .then((res) => {
        if (cancelled) return;
        const likedSet = new Set(Array.isArray(res?.likedIds) ? res.likedIds : []);
        setPrompts((prev) => {
          let changed = false;
          const updated = prev.map((item) => {
            const nextLiked = likedSet.has(item.id);
            if (Boolean(item.userLiked) !== nextLiked) {
              changed = true;
              return { ...item, userLiked: nextLiked };
            }
            return item;
          });
          return changed ? updated : prev;
        });
      })
      .catch((err) => console.error('Error fetching user likes:', err));
    return () => { cancelled = true; };
  }, [isSignedIn, promptIdsKey]);

  const handleCategoryChange = (category) => { setSelectedCategory(category); setCurrentPage(1); };
  const handleSortChange = (nextSort) => { setSortBy(nextSort); setCurrentPage(1); };
  const goToPage = (page) => { if (page >= 1 && page <= pagination.totalPages) setCurrentPage(page); };

  const filteredPrompts = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return q ? prompts.filter((p) => p.role && p.role.toLowerCase().includes(q)) : prompts;
  }, [prompts, searchQuery]);

  const noResultSuggestions = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q || filteredPrompts.length > 0) return { keywords: [], relatedCategories: [], trendingPrompts: [] };

    const freq = new Map();
    prompts.forEach((p) => {
      [p.title, p.role].filter(Boolean).join(' ')
        .split(/[\s,/、，。.!?;:()[\]{}\-_|]+/)
        .map((w) => w.trim())
        .filter((w) => w.length >= 2)
        .forEach((w) => freq.set(w, (freq.get(w) || 0) + 1));
    });

    const sorted = Array.from(freq.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([w]) => w)
      .filter((w) => !q.includes(w.toLowerCase()));
    const related = sorted.filter((w) => w.toLowerCase().includes(q) || q.includes(w.toLowerCase()));
    const keywords = (related.length ? [...related, ...sorted.filter((w) => !related.includes(w))] : sorted).slice(0, 6);

    const matchedCategories = categories.filter((c) => c.toLowerCase().includes(q) || q.includes(c.toLowerCase()));
    const relatedCategories = matchedCategories.length ? matchedCategories : categories.slice(0, 6);
    const trendingPrompts = [...prompts].sort((a, b) => (b.likes || 0) - (a.likes || 0)).slice(0, 3);
    return { keywords, relatedCategories, trendingPrompts };
  }, [searchQuery, filteredPrompts.length, prompts, categories]);

  const structuredData = useMemo(() => {
    if (!Array.isArray(prompts) || !prompts.length) return null;
    const isZh = language === 'zh';
    const name = isZh ? 'AI提示词合集' : 'AI Prompt Collection';
    return generateSchemaGraph([
      generatePromptListSchema(prompts, {
        name,
        description: isZh ? '精选的AI提示词集合，支持ChatGPT、Claude等模型' : 'Curated collection of AI prompts for ChatGPT, Claude, and more',
        url: '/public',
      }),
      generateBreadcrumbSchema([
        { name: isZh ? '首页' : 'Home', url: '/' },
        { name: isZh ? '提示词合集' : 'Prompt Collection', url: '/public' },
      ]),
      {
        '@type': 'CollectionPage',
        '@id': `${process.env.NEXT_PUBLIC_BASE_URL || 'https://prompt-minder.com'}/public#collection`,
        name,
        description: isZh ? '浏览社区贡献的优质AI提示词' : 'Browse quality AI prompts contributed by the community',
        numberOfItems: pagination.total,
        hasPart: prompts.slice(0, 10).map((p) => ({
          '@type': 'CreativeWork',
          name: p.title || p.role,
          description: p.content?.substring(0, 100),
        })),
      },
    ]);
  }, [prompts, pagination.total, language]);

  const handleContributeSubmit = async (e) => {
    e.preventDefault();
    const checks = [
      ['title', t.publicPage.contributeTitleRequired],
      ['role', t.publicPage.contributeRoleRequired],
      ['content', t.publicPage.contributeContentRequired],
    ];
    for (const [field, message] of checks) {
      if (!contributeForm[field].trim()) {
        toast({ title: t.publicPage.toast.validationFailed, description: message, variant: 'destructive' });
        return;
      }
    }

    setIsSubmitting(true);
    try {
      await apiClient.request('/api/contributions', {
        method: 'POST',
        body: {
          title: contributeForm.title.trim(),
          role: contributeForm.role.trim(),
          content: contributeForm.content.trim(),
          language: contributeForm.language,
        },
      });
      toast({ title: t.publicPage.toast.submitSuccess, description: t.publicPage.contributeSuccess, variant: 'default' });
      setContributeForm(EMPTY_CONTRIBUTE_FORM);
      setIsContributeOpen(false);
    } catch (err) {
      console.error('Error submitting contribution:', err);
      toast({ title: t.publicPage.toast.submitFailed, description: err.message || t.publicPage.contributeError, variant: 'destructive' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const setField = (field, value) => setContributeForm((prev) => ({ ...prev, [field]: value }));

  if (loading || !t?.publicPage) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-foreground/70" />
          {loading && <p className="mt-4 text-muted-foreground">{t?.publicPage?.loading || 'Loading...'}</p>}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <div className="text-red-500 text-xl mb-4 dark:text-red-300">⚠️</div>
          <p className="text-muted-foreground">{t.publicPage.error || 'Error loading prompts'}</p>
          <p className="text-sm text-muted-foreground mt-2">{error}</p>
          <button
            onClick={() => window.location.reload()}
            className="mt-4 px-4 py-2 rounded bg-primary text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
          >
            {t.publicPage.retry || 'Retry'}
          </button>
        </div>
      </div>
    );
  }

  const tp = t.publicPage;
  const pageNavClass = (enabled) =>
    `flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-all duration-300 border border-border ${
      enabled ? 'bg-card text-muted-foreground hover:bg-accent hover:text-accent-foreground' : 'bg-muted text-muted-foreground/60 cursor-not-allowed'
    }`;

  return (
    <div className="min-h-screen bg-background text-foreground">
      {structuredData && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }} />
      )}
      <div className="fixed inset-x-0 top-0 h-px bg-border pointer-events-none -z-10" />
      <div className="relative align-center justify-center">
        <div className="container mx-auto max-w-7xl px-4 py-12 sm:py-16 lg:py-20">
          <div className="text-center mb-16 space-y-6">
            <div className="space-y-4">
              <h1 className="text-4xl sm:text-5xl lg:text-6xl font-semibold tracking-tight text-foreground leading-tight">{tp.title}</h1>
              <div className="h-px w-20 bg-foreground/60 mx-auto" />
            </div>
            <p className="text-lg sm:text-xl text-muted-foreground max-w-3xl mx-auto leading-relaxed">{tp.subtitle}</p>
            <div className="flex items-center justify-center gap-3 text-sm text-muted-foreground">
              <div className="h-px bg-border w-12" />
              <span className="px-3 py-1 rounded-full border border-border bg-card">
                {tp.totalPrompts.replace('{count}', pagination.total)}
              </span>
              <div className="h-px bg-border w-12" />
            </div>
          </div>

          <div className="mb-12 max-w-4xl mx-auto">
            <div className="flex flex-col sm:flex-row gap-4 items-center">
              <div className="relative flex-1 max-w-2xl">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground h-5 w-5 z-10 pointer-events-none" />
                <Input
                  type="text"
                  placeholder={tp.searchPlaceholder}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-12 pr-12 h-12 text-lg bg-card border-border focus:border-ring focus:ring-2 focus:ring-ring/20 transition-colors"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="absolute right-4 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors z-10"
                    title={tp.clearSearch}
                  >
                    <X className="h-5 w-5" />
                  </button>
                )}
              </div>

              <Dialog open={isContributeOpen} onOpenChange={setIsContributeOpen}>
                <DialogTrigger asChild>
                  <Button className="h-12 px-6 bg-primary text-primary-foreground hover:bg-primary/90 whitespace-nowrap">
                    <Plus className="w-5 h-5 mr-2" />
                    {tp.contributeButton}
                  </Button>
                </DialogTrigger>
                <DialogContent className="sm:max-w-md">
                  <DialogHeader>
                    <DialogTitle>{tp.contributeModalTitle}</DialogTitle>
                    <DialogDescription>{tp.contributeModalDescription}</DialogDescription>
                  </DialogHeader>
                  <form onSubmit={handleContributeSubmit} className="space-y-4">
                    {[
                      { id: 'contribute-title', field: 'title', label: tp.contributeTitleLabel, placeholder: tp.contributeTitlePlaceholder },
                      { id: 'contribute-role', field: 'role', label: tp.contributeRoleLabel, placeholder: tp.contributeRolePlaceholder },
                    ].map(({ id, field, label, placeholder }) => (
                      <div key={field} className="space-y-2">
                        <Label htmlFor={id}>{label}</Label>
                        <Input
                          id={id}
                          value={contributeForm[field]}
                          onChange={(e) => setField(field, e.target.value)}
                          placeholder={placeholder}
                          required
                          disabled={isSubmitting}
                        />
                      </div>
                    ))}
                    <div className="space-y-2">
                      <Label htmlFor="contribute-content">{tp.contributeContentLabel}</Label>
                      <Textarea
                        id="contribute-content"
                        value={contributeForm.content}
                        onChange={(e) => setField('content', e.target.value)}
                        placeholder={tp.contributeContentPlaceholder}
                        rows={6}
                        required
                        disabled={isSubmitting}
                        className="resize-none"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>{language === 'zh' ? '语言' : 'Language'}</Label>
                      <div className="flex gap-4">
                        {[['zh', '中文'], ['en', 'English']].map(([val, label]) => (
                          <label key={val} className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="radio"
                              name="contribute-language"
                              value={val}
                              checked={contributeForm.language === val}
                              onChange={(e) => setField('language', e.target.value)}
                              disabled={isSubmitting}
                              className="w-4 h-4 text-slate-900 dark:text-foreground"
                            />
                            <span className="text-sm">{label}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                    <div className="flex justify-end space-x-2 pt-4">
                      <Button type="button" variant="outline" onClick={() => setIsContributeOpen(false)} disabled={isSubmitting}>
                        {tp.contributeCancel}
                      </Button>
                      <Button type="submit" disabled={isSubmitting} className="bg-primary text-primary-foreground hover:bg-primary/90">
                        {isSubmitting ? tp.contributeSubmitting : tp.contributeSubmit}
                      </Button>
                    </div>
                  </form>
                </DialogContent>
              </Dialog>
            </div>

            <div className="flex justify-center gap-2 mt-6">
              {[
                { id: 'created_at', Icon: Clock, label: language === 'zh' ? '最新' : 'Latest' },
                { id: 'likes', Icon: Heart, label: language === 'zh' ? '最热' : 'Popular' },
              ].map(({ id, Icon, label }) => (
                <button
                  key={id}
                  onClick={() => handleSortChange(id)}
                  className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium transition-all duration-300 ${sortBy === id ? PILL_ACTIVE : PILL_IDLE}`}
                >
                  <Icon className="w-4 h-4" />
                  {label}
                </button>
              ))}
            </div>

            {categories.length > 0 && (
              <div className="flex flex-wrap gap-2 justify-center mt-4">
                {['', ...categories].map((category) => (
                  <button
                    key={category || '__all__'}
                    onClick={() => handleCategoryChange(category)}
                    className={`px-4 py-2 rounded-full text-sm font-medium transition-all duration-300 ${selectedCategory === category ? PILL_ACTIVE : PILL_IDLE}`}
                  >
                    {category || (language === 'zh' ? '全部' : 'All')}
                  </button>
                ))}
              </div>
            )}
          </div>

          {filteredPrompts.length > 0 ? (
            <div className="masonry-container columns-1 sm:columns-2 lg:columns-3 xl:columns-4 gap-6">
              {filteredPrompts.map((p, i) => (
                <div
                  key={`${language}-${searchQuery}-${i}`}
                  className="masonry-item animate-fade-in-up"
                  style={{ animationDelay: `${Math.min(i * 50, 1000)}ms` }}
                >
                  <PromptCard prompt={p} />
                </div>
              ))}
            </div>
          ) : searchQuery ? (
            <div className="mx-auto max-w-4xl py-16">
              <div className="text-center mb-8">
                <div className="text-gray-400 dark:text-gray-500 text-6xl mb-4">🔍</div>
                <h3 className="text-xl font-medium text-muted-foreground mb-2">{tp.noResults}</h3>
                <p className="text-muted-foreground mb-6">
                  {tp.tryOtherKeywords}{' '}
                  <button onClick={() => setSearchQuery('')} className="text-foreground underline underline-offset-4 hover:text-muted-foreground">
                    {tp.clearSearch}
                  </button>
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {[
                  {
                    Icon: Sparkles,
                    title: tp.recommendedKeywordsTitle,
                    items: noResultSuggestions.keywords,
                    empty: tp.noSuggestions,
                    onClick: (k) => setSearchQuery(k),
                  },
                  {
                    Icon: Filter,
                    title: tp.relatedCategoriesTitle,
                    items: noResultSuggestions.relatedCategories,
                    empty: tp.noCategories,
                    onClick: (c) => { handleCategoryChange(c); setSearchQuery(''); },
                  },
                ].map(({ Icon, title, items, empty, onClick }) => (
                  <div key={title} className="rounded-xl border border-border bg-card p-4">
                    <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-gray-700 dark:text-gray-200">
                      <Icon className="h-4 w-4" />
                      {title}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {items.length > 0 ? items.map((item) => (
                        <button
                          key={item}
                          onClick={() => onClick(item)}
                          className="rounded-full border border-border bg-background px-3 py-1 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
                        >
                          {item}
                        </button>
                      )) : <p className="text-sm text-gray-500 dark:text-gray-400">{empty}</p>}
                    </div>
                  </div>
                ))}

                <div className="rounded-xl border border-border bg-card p-4">
                  <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-gray-700 dark:text-gray-200">
                    <TrendingUp className="h-4 w-4" />
                    {tp.trendingContentTitle}
                  </div>
                  <div className="space-y-2">
                    {noResultSuggestions.trendingPrompts.length > 0 ? noResultSuggestions.trendingPrompts.map((prompt) => (
                      <button
                        key={prompt.id}
                        onClick={() => setSearchQuery(prompt.title || prompt.role || '')}
                        className="flex w-full items-start justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2 text-left transition-colors hover:bg-accent hover:text-accent-foreground"
                      >
                        <span className="line-clamp-1 text-sm">{prompt.title || prompt.role}</span>
                        <span className="shrink-0 text-xs opacity-80">♥ {prompt.likes || 0}</span>
                      </button>
                    )) : <p className="text-sm text-gray-500 dark:text-gray-400">{tp.noTrendingContent}</p>}
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          {!searchQuery && pagination.totalPages > 1 && (
            <div className="mt-12 flex justify-center items-center gap-2">
              <button
                onClick={() => pagination.hasPreviousPage && setCurrentPage((p) => p - 1)}
                disabled={!pagination.hasPreviousPage}
                className={pageNavClass(pagination.hasPreviousPage)}
              >
                <ChevronLeft className="w-4 h-4" />
                <span className="hidden sm:inline">{tp.pagination.previous}</span>
              </button>

              <div className="flex items-center gap-2">
                {buildPageList(pagination.currentPage, pagination.totalPages).map((page) =>
                  typeof page === 'string' ? (
                    <span key={page} className="px-2 text-gray-400 dark:text-gray-600">...</span>
                  ) : (
                    <button
                      key={page}
                      onClick={() => goToPage(page)}
                      className={`min-w-[2.5rem] h-10 px-3 rounded-lg font-medium transition-all duration-300 ${
                        page === pagination.currentPage ? PILL_ACTIVE : PILL_IDLE
                      }`}
                    >
                      {page}
                    </button>
                  )
                )}
              </div>

              <button
                onClick={() => pagination.hasNextPage && setCurrentPage((p) => p + 1)}
                disabled={!pagination.hasNextPage}
                className={pageNavClass(pagination.hasNextPage)}
              >
                <span className="hidden sm:inline">{tp.pagination.next}</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      <Footer t={t.footer} variant="transparent" />

      {showBackToTop && (
        <button
          onClick={scrollToTop}
          className="fixed bottom-8 right-8 z-50 w-12 h-12 bg-primary hover:bg-primary/90 text-primary-foreground rounded-full border border-border focus:outline-none focus:ring-2 focus:ring-ring/40"
          title="回到顶部/backtotop"
          aria-label="Back to top"
        >
          <ChevronUp className="w-6 h-6 mx-auto" />
        </button>
      )}
    </div>
  );
}
