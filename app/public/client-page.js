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
    const [contributeForm, setContributeForm] = useState({
        title: '',
        role: '',
        content: '',
        language: 'zh'
    });
    const [isSubmitting, setIsSubmitting] = useState(false);
    
    // 分类筛选状态
    const [categories, setCategories] = useState([]);
    const categoriesLoadedRef = useRef(false);
    const [selectedCategory, setSelectedCategory] = useState('');
    
    // 排序状态
    const [sortBy, setSortBy] = useState('created_at');
    
    // 分页状态
    const [currentPage, setCurrentPage] = useState(1);
    const [pageSize] = useState(20);
    const [pagination, setPagination] = useState({
        total: 0,
        totalPages: 0,
        currentPage: 1,
        pageSize: 20,
        hasNextPage: false,
        hasPreviousPage: false
    });
    
    // 滚动监听器
    useEffect(() => {
        const handleScroll = () => {
            const scrollTop = window.pageYOffset || document.documentElement.scrollTop;
            setShowBackToTop(scrollTop > 300); // 滚动超过300px时显示按钮
        };

        window.addEventListener('scroll', handleScroll);
        
        // 确保页面默认在顶部
        window.scrollTo(0, 0);
        
        return () => window.removeEventListener('scroll', handleScroll);
    }, []);

    // 回到顶部函数
    const scrollToTop = () => {
        window.scrollTo({
            top: 0,
            behavior: 'smooth'
        });
    };

    useEffect(() => {
        categoriesLoadedRef.current = false;
        setCategories([]);
    }, [language]);
    
    useEffect(() => {
        let cancelled = false;
        const fetchPrompts = async () => {
            try {
                setLoading(true);
                setError(null);

                const params = new URLSearchParams({
                    lang: language,
                    page: currentPage.toString(),
                    pageSize: pageSize.toString(),
                    sortBy: sortBy,
                    sortOrder: 'desc',
                    includeUserLikes: 'false',
                });
                const shouldLoadCategories = !categoriesLoadedRef.current;
                params.set('includeCategories', String(shouldLoadCategories));
                if (selectedCategory) {
                    params.set('category', selectedCategory);
                }

                const data = await apiClient.request(`/api/prompts/public?${params.toString()}`);
                if (cancelled) return;
                const nextPrompts = data.prompts || [];
                setPrompts(nextPrompts);
                if (shouldLoadCategories && Array.isArray(data.categories)) {
                    setCategories(data.categories);
                    categoriesLoadedRef.current = true;
                }
                setPagination(data.pagination || {
                    total: 0,
                    totalPages: 0,
                    currentPage: 1,
                    pageSize: 20,
                    hasNextPage: false,
                    hasPreviousPage: false
                });

                // 滚动到顶部
                scrollToTop();
            } catch (err) {
                if (cancelled) return;
                console.error('Error fetching prompts:', err);
                setError(err.message);
            } finally {
                if (!cancelled) setLoading(false);
            }
        };

        fetchPrompts();
        return () => {
            cancelled = true;
        };
    }, [language, currentPage, pageSize, selectedCategory, sortBy]); // 当语言、页码、分类或排序改变时重新获取数据

    // 仅登录用户额外查询当前页的点赞状态，确保公共列表完全命中 CDN 与服务端缓存
    const promptIdsKey = useMemo(() => prompts.map((p) => p.id).join(','), [prompts]);
    useEffect(() => {
        if (!isSignedIn || !promptIdsKey) return;
        let cancelled = false;

        const fetchLikedIds = async () => {
            try {
                const res = await apiClient.request(`/api/prompts/like?promptIds=${encodeURIComponent(promptIdsKey)}`);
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
            } catch (err) {
                console.error('Error fetching user likes:', err);
            }
        };

        fetchLikedIds();
        return () => {
            cancelled = true;
        };
    }, [isSignedIn, promptIdsKey]);
    
    // 切换分类时重置页码
    const handleCategoryChange = (category) => {
        setSelectedCategory(category);
        setCurrentPage(1);
    };

    // 切换排序时重置页码
    const handleSortChange = (newSortBy) => {
        setSortBy(newSortBy);
        setCurrentPage(1);
    };

    // 分页导航函数
    const goToPage = (page) => {
        if (page >= 1 && page <= pagination.totalPages) {
            setCurrentPage(page);
        }
    };

    const nextPage = () => {
        if (pagination.hasNextPage) {
            setCurrentPage(prev => prev + 1);
        }
    };

    const previousPage = () => {
        if (pagination.hasPreviousPage) {
            setCurrentPage(prev => prev - 1);
        }
    };

    // 过滤后的提示词列表 (现在只用于客户端搜索显示)
    const filteredPrompts = useMemo(() => {
        if (!searchQuery.trim()) {
            return prompts;
        }
        
        return prompts.filter(prompt => 
            prompt.role && 
            prompt.role.toLowerCase().includes(searchQuery.toLowerCase().trim())
        );
    }, [prompts, searchQuery]);

    const noResultSuggestions = useMemo(() => {
        if (!searchQuery.trim() || filteredPrompts.length > 0) {
            return {
                keywords: [],
                relatedCategories: [],
                trendingPrompts: [],
            };
        }

        const normalizedQuery = searchQuery.toLowerCase().trim();
        const keywordFrequency = new Map();

        prompts.forEach((prompt) => {
            const sourceText = [prompt.title, prompt.role].filter(Boolean).join(' ');
            sourceText
                .split(/[\s,/、，。.!?;:()\[\]{}\-_|]+/)
                .map((word) => word.trim())
                .filter((word) => word.length >= 2)
                .forEach((word) => {
                    keywordFrequency.set(word, (keywordFrequency.get(word) || 0) + 1);
                });
        });

        let keywords = Array.from(keywordFrequency.entries())
            .sort((a, b) => b[1] - a[1])
            .map(([word]) => word)
            .filter((word) => !normalizedQuery.includes(word.toLowerCase()));

        const queryRelatedKeywords = keywords.filter((word) => {
            const normalizedWord = word.toLowerCase();
            return normalizedWord.includes(normalizedQuery) || normalizedQuery.includes(normalizedWord);
        });

        if (queryRelatedKeywords.length > 0) {
            keywords = [...queryRelatedKeywords, ...keywords.filter((word) => !queryRelatedKeywords.includes(word))];
        }

        const keywordsResult = keywords.slice(0, 6);

        let relatedCategories = categories.filter((category) => {
            const normalizedCategory = category.toLowerCase();
            return normalizedCategory.includes(normalizedQuery) || normalizedQuery.includes(normalizedCategory);
        });

        if (relatedCategories.length === 0) {
            relatedCategories = categories.slice(0, 6);
        }

        const trendingPrompts = [...prompts]
            .sort((a, b) => (b.likes || 0) - (a.likes || 0))
            .slice(0, 3);

        return {
            keywords: keywordsResult,
            relatedCategories,
            trendingPrompts,
        };
    }, [searchQuery, filteredPrompts.length, prompts, categories]);

    // 生成GEO优化的结构化数据
    // 注意：Hooks 必须在所有条件 return 之前调用，避免 Hook 顺序变化导致崩溃
    const structuredData = useMemo(() => {
        const promptList = Array.isArray(prompts) ? prompts : [];
        if (!promptList.length) return null;
        
        return generateSchemaGraph([
            // ItemList结构化数据 - 列出所有提示词
            generatePromptListSchema(promptList, {
                name: language === 'zh' ? 'AI提示词合集' : 'AI Prompt Collection',
                description: language === 'zh' 
                    ? '精选的AI提示词集合，支持ChatGPT、Claude等模型'
                    : 'Curated collection of AI prompts for ChatGPT, Claude, and more',
                url: '/public',
            }),
            // 面包屑导航
            generateBreadcrumbSchema([
                { name: language === 'zh' ? '首页' : 'Home', url: '/' },
                { name: language === 'zh' ? '提示词合集' : 'Prompt Collection', url: '/public' },
            ]),
            // CollectionPage结构化数据
            {
                "@type": "CollectionPage",
                "@id": `${process.env.NEXT_PUBLIC_BASE_URL || 'https://prompt-minder.com'}/public#collection`,
                name: language === 'zh' ? 'AI提示词合集' : 'AI Prompt Collection',
                description: language === 'zh' 
                    ? '浏览社区贡献的优质AI提示词'
                    : 'Browse quality AI prompts contributed by the community',
                numberOfItems: pagination.total,
                hasPart: promptList.slice(0, 10).map(p => ({
                    "@type": "CreativeWork",
                    name: p.title || p.role,
                    description: p.content?.substring(0, 100),
                })),
            },
        ]);
    }, [prompts, pagination.total, language]);

    // 清空搜索
    const clearSearch = () => {
        setSearchQuery('');
    };

    const handleSuggestedKeywordClick = (keyword) => {
        setSearchQuery(keyword);
    };

    const handleRelatedCategoryClick = (category) => {
        handleCategoryChange(category);
        setSearchQuery('');
    };

    const handleTrendingPromptClick = (prompt) => {
        setSearchQuery(prompt.title || prompt.role || '');
    };

    // 处理贡献表单提交
    const handleContributeSubmit = async (e) => {
        e.preventDefault();
        
        // 表单验证
        if (!contributeForm.title.trim()) {
            toast({
                title: t.publicPage.toast.validationFailed,
                description: t.publicPage.contributeTitleRequired,
                variant: "destructive",
            });
            return;
        }
        if (!contributeForm.role.trim()) {
            toast({
                title: t.publicPage.toast.validationFailed,
                description: t.publicPage.contributeRoleRequired,
                variant: "destructive",
            });
            return;
        }
        if (!contributeForm.content.trim()) {
            toast({
                title: t.publicPage.toast.validationFailed,
                description: t.publicPage.contributeContentRequired,
                variant: "destructive",
            });
            return;
        }

        setIsSubmitting(true);
        
        try {
            await apiClient.request('/api/contributions', {
                method: 'POST',
                body: {
                    title: contributeForm.title.trim(),
                    role: contributeForm.role.trim(),
                    content: contributeForm.content.trim(),
                    language: contributeForm.language
                },
            });
            
            // 成功提示
            toast({
                title: t.publicPage.toast.submitSuccess,
                description: t.publicPage.contributeSuccess,
                variant: "default",
            });
            
            // 重置表单
            setContributeForm({
                title: '',
                role: '',
                content: '',
                language: 'zh'
            });
            
            // 关闭弹窗
            setIsContributeOpen(false);
        } catch (error) {
            console.error('Error submitting contribution:', error);
            toast({
                title: t.publicPage.toast.submitFailed,
                description: error.message || t.publicPage.contributeError,
                variant: "destructive",
            });
        } finally {
            setIsSubmitting(false);
        }
    };

    // 处理贡献表单输入变化
    const handleContributeInputChange = (field, value) => {
        setContributeForm(prev => ({
            ...prev,
            [field]: value
        }));
    };
    
    // Loading state
    if (loading) {
        return (
            <div className="min-h-screen bg-background flex items-center justify-center">
                <div className="text-center">
                    <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-foreground/70"></div>
                    <p className="mt-4 text-muted-foreground">
                        {t && t.publicPage ? t.publicPage.loading || 'Loading...' : 'Loading...'}
                    </p>
                </div>
            </div>
        );
    }
    
    // Error state
    if (error) {
        return (
            <div className="min-h-screen bg-background flex items-center justify-center">
                <div className="text-center">
                    <div className="text-red-500 text-xl mb-4 dark:text-red-300">⚠️</div>
                    <p className="text-muted-foreground">
                        {t && t.publicPage ? t.publicPage.error || 'Error loading prompts' : 'Error loading prompts'}
                    </p>
                    <p className="text-sm text-muted-foreground mt-2">{error}</p>
                    <button 
                        onClick={() => window.location.reload()} 
                        className="mt-4 px-4 py-2 rounded bg-primary text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
                    >
                        {t && t.publicPage ? t.publicPage.retry || 'Retry' : 'Retry'}
                    </button>
                </div>
            </div>
        );
    }
    
    // Handle case where translations are not loaded yet
    if (!t || !t.publicPage) {
        return (
            <div className="min-h-screen bg-background flex items-center justify-center">
                <div className="text-center">
                    <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-foreground/70"></div>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-background text-foreground">
            {/* GEO优化：提示词合集结构化数据 */}
            {structuredData && (
                <script
                    type="application/ld+json"
                    dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
                />
            )}
            {/* Background decoration */}
            <div className="fixed inset-x-0 top-0 h-px bg-border pointer-events-none -z-10" />
            <div className="relative align-center justify-center">
                <div className="container mx-auto max-w-7xl px-4 py-12 sm:py-16 lg:py-20">
                    {/* Enhanced header section */}
                    <div className="text-center mb-16 space-y-6">
                        <div className="space-y-4">
                            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-semibold tracking-tight text-foreground leading-tight">
                                {t.publicPage.title}
                            </h1>
                            <div className="h-px w-20 bg-foreground/60 mx-auto" />
                        </div>
                        
                        <p className="text-lg sm:text-xl text-muted-foreground max-w-3xl mx-auto leading-relaxed">
                            {t.publicPage.subtitle}
                        </p>
                        
                        <div className="flex items-center justify-center gap-3 text-sm text-muted-foreground">
                            <div className="h-px bg-border w-12" />
                            <span className="px-3 py-1 rounded-full border border-border bg-card">
                                {t.publicPage.totalPrompts.replace('{count}', pagination.total)}
                            </span>
                            <div className="h-px bg-border w-12" />
                        </div>
                    </div>

                    {/* 搜索框和贡献按钮 */}
                    <div className="mb-12 max-w-4xl mx-auto">
                        <div className="flex flex-col sm:flex-row gap-4 items-center">
                            {/* 搜索框 */}
                            <div className="relative flex-1 max-w-2xl">
                                <Search className="absolute left-4 top-1/2 transform -translate-y-1/2 text-muted-foreground h-5 w-5 z-10 pointer-events-none" />
                                <Input
                                    type="text"
                                    placeholder={t.publicPage.searchPlaceholder}
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    className="pl-12 pr-12 h-12 text-lg bg-card border-border focus:border-ring focus:ring-2 focus:ring-ring/20 transition-colors"
                                />
                                {searchQuery && (
                                    <button
                                        onClick={clearSearch}
                                        className="absolute right-4 top-1/2 transform -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors z-10"
                                        title={t.publicPage.clearSearch}
                                    >
                                        <X className="h-5 w-5" />
                                    </button>
                                )}
                            </div>
                            
                            {/* 贡献按钮 */}
                            <Dialog open={isContributeOpen} onOpenChange={setIsContributeOpen}>
                                <DialogTrigger asChild>
                                    <Button 
                                        className="h-12 px-6 bg-primary text-primary-foreground hover:bg-primary/90 whitespace-nowrap"
                                    >
                                        <Plus className="w-5 h-5 mr-2" />
                                        {t.publicPage.contributeButton}
                                    </Button>
                                </DialogTrigger>
                                <DialogContent className="sm:max-w-md">
                                    <DialogHeader>
                                        <DialogTitle>{t.publicPage.contributeModalTitle}</DialogTitle>
                                        <DialogDescription>
                                            {t.publicPage.contributeModalDescription}
                                        </DialogDescription>
                                    </DialogHeader>
                                    
                                    <form onSubmit={handleContributeSubmit} className="space-y-4">
                                        {/* 标题 */}
                                        <div className="space-y-2">
                                            <Label htmlFor="contribute-title">{t.publicPage.contributeTitleLabel}</Label>
                                            <Input
                                                id="contribute-title"
                                                value={contributeForm.title}
                                                onChange={(e) => handleContributeInputChange('title', e.target.value)}
                                                placeholder={t.publicPage.contributeTitlePlaceholder}
                                                required
                                                disabled={isSubmitting}
                                            />
                                        </div>
                                        
                                        {/* 角色/类别 */}
                                        <div className="space-y-2">
                                            <Label htmlFor="contribute-role">{t.publicPage.contributeRoleLabel}</Label>
                                            <Input
                                                id="contribute-role"
                                                value={contributeForm.role}
                                                onChange={(e) => handleContributeInputChange('role', e.target.value)}
                                                placeholder={t.publicPage.contributeRolePlaceholder}
                                                required
                                                disabled={isSubmitting}
                                            />
                                        </div>
                                        
                                        {/* 提示词内容 */}
                                        <div className="space-y-2">
                                            <Label htmlFor="contribute-content">{t.publicPage.contributeContentLabel}</Label>
                                            <Textarea
                                                id="contribute-content"
                                                value={contributeForm.content}
                                                onChange={(e) => handleContributeInputChange('content', e.target.value)}
                                                placeholder={t.publicPage.contributeContentPlaceholder}
                                                rows={6}
                                                required
                                                disabled={isSubmitting}
                                                className="resize-none"
                                            />
                                        </div>
                                        
                                        {/* 语言选择 */}
                                        <div className="space-y-2">
                                            <Label>{language === 'zh' ? '语言' : 'Language'}</Label>
                                            <div className="flex gap-4">
                                                <label className="flex items-center gap-2 cursor-pointer">
                                                    <input
                                                        type="radio"
                                                        name="contribute-language"
                                                        value="zh"
                                                        checked={contributeForm.language === 'zh'}
                                                        onChange={(e) => handleContributeInputChange('language', e.target.value)}
                                                        disabled={isSubmitting}
                                                        className="w-4 h-4 text-slate-900 dark:text-foreground"
                                                    />
                                                    <span className="text-sm">中文</span>
                                                </label>
                                                <label className="flex items-center gap-2 cursor-pointer">
                                                    <input
                                                        type="radio"
                                                        name="contribute-language"
                                                        value="en"
                                                        checked={contributeForm.language === 'en'}
                                                        onChange={(e) => handleContributeInputChange('language', e.target.value)}
                                                        disabled={isSubmitting}
                                                        className="w-4 h-4 text-slate-900 dark:text-foreground"
                                                    />
                                                    <span className="text-sm">English</span>
                                                </label>
                                            </div>
                                        </div>
                                        
                                        {/* 按钮 */}
                                        <div className="flex justify-end space-x-2 pt-4">
                                            <Button 
                                                type="button" 
                                                variant="outline" 
                                                onClick={() => setIsContributeOpen(false)}
                                                disabled={isSubmitting}
                                            >
                                                {t.publicPage.contributeCancel}
                                            </Button>
                                            <Button 
                                                type="submit" 
                                                disabled={isSubmitting}
                                                className="bg-primary text-primary-foreground hover:bg-primary/90"
                                            >
                                                {isSubmitting ? t.publicPage.contributeSubmitting : t.publicPage.contributeSubmit}
                                            </Button>
                                        </div>
                                    </form>
                                </DialogContent>
                            </Dialog>
                        </div>
                        
                        {/* 排序选择器 */}
                        <div className="flex justify-center gap-2 mt-6">
                            <button
                                onClick={() => handleSortChange('created_at')}
                                className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium transition-all duration-300 ${
                                        sortBy === 'created_at'
                                        ? 'bg-primary text-primary-foreground'
                                        : 'bg-card text-muted-foreground border border-border hover:bg-accent hover:text-accent-foreground'
                                }`}
                            >
                                <Clock className="w-4 h-4" />
                                {language === 'zh' ? '最新' : 'Latest'}
                            </button>
                            <button
                                onClick={() => handleSortChange('likes')}
                                className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium transition-all duration-300 ${
                                        sortBy === 'likes'
                                        ? 'bg-primary text-primary-foreground'
                                        : 'bg-card text-muted-foreground border border-border hover:bg-accent hover:text-accent-foreground'
                                }`}
                            >
                                <Heart className="w-4 h-4" />
                                {language === 'zh' ? '最热' : 'Popular'}
                            </button>
                        </div>

                        {/* 分类筛选器 */}
                        {categories.length > 0 && (
                            <div className="flex flex-wrap gap-2 justify-center mt-4">
                                <button
                                    onClick={() => handleCategoryChange('')}
                                    className={`px-4 py-2 rounded-full text-sm font-medium transition-all duration-300 ${
                                            selectedCategory === ''
                                            ? 'bg-primary text-primary-foreground'
                                            : 'bg-card text-muted-foreground border border-border hover:bg-accent hover:text-accent-foreground'
                                    }`}
                                >
                                    {language === 'zh' ? '全部' : 'All'}
                                </button>
                                {categories.map((category) => (
                                    <button
                                        key={category}
                                        onClick={() => handleCategoryChange(category)}
                                        className={`px-4 py-2 rounded-full text-sm font-medium transition-all duration-300 ${
                                                selectedCategory === category
                                                ? 'bg-primary text-primary-foreground'
                                                : 'bg-card text-muted-foreground border border-border hover:bg-accent hover:text-accent-foreground'
                                        }`}
                                    >
                                        {category}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* Masonry/Waterfall layout */}
                    {filteredPrompts.length > 0 ? (
                        <div className="masonry-container columns-1 sm:columns-2 lg:columns-3 xl:columns-4 gap-6">
                            {filteredPrompts.map((p, i) => (
                                <div
                                    key={`${language}-${searchQuery}-${i}`} // 添加语言和搜索前缀确保key唯一性
                                    className="masonry-item animate-fade-in-up"
                                    style={{
                                        animationDelay: `${Math.min(i * 50, 1000)}ms`
                                    }}
                                >
                                    <PromptCard prompt={p} />
                                </div>
                            ))}
                        </div>
                    ) : searchQuery ? (
                        // 搜索无结果提示
                        (<div className="mx-auto max-w-4xl py-16">
                            <div className="text-center mb-8">
                                <div className="text-gray-400 dark:text-gray-500 text-6xl mb-4">🔍</div>
                                <h3 className="text-xl font-medium text-muted-foreground mb-2">
                                    {t.publicPage.noResults}
                                </h3>
                                <p className="text-muted-foreground mb-6">
                                    {t.publicPage.tryOtherKeywords}{' '}
                                    <button
                                        onClick={clearSearch}
                                        className="text-foreground underline underline-offset-4 hover:text-muted-foreground"
                                    >
                                        {t.publicPage.clearSearch}
                                    </button>
                                </p>
                            </div>

                            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                                <div className="rounded-xl border border-border bg-card p-4">
                                    <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-gray-700 dark:text-gray-200">
                                        <Sparkles className="h-4 w-4" />
                                        {t.publicPage.recommendedKeywordsTitle}
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                        {noResultSuggestions.keywords.length > 0 ? noResultSuggestions.keywords.map((keyword) => (
                                            <button
                                                key={keyword}
                                                onClick={() => handleSuggestedKeywordClick(keyword)}
                                        className="rounded-full border border-border bg-background px-3 py-1 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
                                            >
                                                {keyword}
                                            </button>
                                        )) : (
                                            <p className="text-sm text-gray-500 dark:text-gray-400">
                                                {t.publicPage.noSuggestions}
                                            </p>
                                        )}
                                    </div>
                                </div>

                                <div className="rounded-xl border border-border bg-card p-4">
                                    <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-gray-700 dark:text-gray-200">
                                        <Filter className="h-4 w-4" />
                                        {t.publicPage.relatedCategoriesTitle}
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                        {noResultSuggestions.relatedCategories.length > 0 ? noResultSuggestions.relatedCategories.map((category) => (
                                            <button
                                                key={category}
                                                onClick={() => handleRelatedCategoryClick(category)}
                                                className="rounded-full border border-border bg-background px-3 py-1 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
                                            >
                                                {category}
                                            </button>
                                        )) : (
                                            <p className="text-sm text-gray-500 dark:text-gray-400">
                                                {t.publicPage.noCategories}
                                            </p>
                                        )}
                                    </div>
                                </div>

                                <div className="rounded-xl border border-border bg-card p-4">
                                    <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-gray-700 dark:text-gray-200">
                                        <TrendingUp className="h-4 w-4" />
                                        {t.publicPage.trendingContentTitle}
                                    </div>
                                    <div className="space-y-2">
                                        {noResultSuggestions.trendingPrompts.length > 0 ? noResultSuggestions.trendingPrompts.map((prompt) => (
                                            <button
                                                key={prompt.id}
                                                onClick={() => handleTrendingPromptClick(prompt)}
                                                className="flex w-full items-start justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2 text-left transition-colors hover:bg-accent hover:text-accent-foreground"
                                            >
                                                <span className="line-clamp-1 text-sm">{prompt.title || prompt.role}</span>
                                                <span className="shrink-0 text-xs opacity-80">♥ {prompt.likes || 0}</span>
                                            </button>
                                        )) : (
                                            <p className="text-sm text-gray-500 dark:text-gray-400">
                                                {t.publicPage.noTrendingContent}
                                            </p>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>)
                    ) : null}

                    {/* 分页控件 - 只在非搜索状态下显示 */}
                    {!searchQuery && pagination.totalPages > 1 && (
                        <div className="mt-12 flex justify-center items-center gap-2">
                            {/* 上一页按钮 */}
                            <button
                                onClick={previousPage}
                                disabled={!pagination.hasPreviousPage}
                                className={`
                                    flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-all duration-300
                                    ${pagination.hasPreviousPage
                                        ? 'bg-card text-muted-foreground hover:bg-accent hover:text-accent-foreground border border-border'
                                        : 'bg-muted text-muted-foreground/60 cursor-not-allowed border border-border'
                                    }
                                `}
                            >
                                <ChevronLeft className="w-4 h-4" />
                                <span className="hidden sm:inline">{t.publicPage.pagination.previous}</span>
                            </button>

                            {/* 页码按钮 */}
                            <div className="flex items-center gap-2">
                                {(() => {
                                    const pages = [];
                                    const totalPages = pagination.totalPages;
                                    const current = pagination.currentPage;
                                    
                                    // 始终显示第一页
                                    pages.push(1);
                                    
                                    // 计算显示范围
                                    let startPage = Math.max(2, current - 1);
                                    let endPage = Math.min(totalPages - 1, current + 1);
                                    
                                    // 如果当前页靠近开始，多显示后面的页
                                    if (current <= 3) {
                                        endPage = Math.min(totalPages - 1, 4);
                                    }
                                    
                                    // 如果当前页靠近结束，多显示前面的页
                                    if (current >= totalPages - 2) {
                                        startPage = Math.max(2, totalPages - 3);
                                    }
                                    
                                    // 添加省略号（如果需要）
                                    if (startPage > 2) {
                                        pages.push('ellipsis-start');
                                    }
                                    
                                    // 添加中间页码
                                    for (let i = startPage; i <= endPage; i++) {
                                        pages.push(i);
                                    }
                                    
                                    // 添加省略号（如果需要）
                                    if (endPage < totalPages - 1) {
                                        pages.push('ellipsis-end');
                                    }
                                    
                                    // 始终显示最后一页（如果总页数大于1）
                                    if (totalPages > 1) {
                                        pages.push(totalPages);
                                    }
                                    
                                    return pages.map((page, index) => {
                                        if (typeof page === 'string') {
                                            // 省略号
                                            return (
                                                <span
                                                    key={page}
                                                    className="px-2 text-gray-400 dark:text-gray-600"
                                                >
                                                    ...
                                                </span>
                                            );
                                        }
                                        
                                        const isActive = page === current;
                                        return (
                                            <button
                                                key={page}
                                                onClick={() => goToPage(page)}
                                                className={`
                                                    min-w-[2.5rem] h-10 px-3 rounded-lg font-medium transition-all duration-300
                                                    ${isActive
                                        ? 'bg-primary text-primary-foreground'
                                        : 'bg-card text-muted-foreground hover:bg-accent hover:text-accent-foreground border border-border'
                                                    }
                                                `}
                                            >
                                                {page}
                                            </button>
                                        );
                                    });
                                })()}
                            </div>

                            {/* 下一页按钮 */}
                            <button
                                onClick={nextPage}
                                disabled={!pagination.hasNextPage}
                                className={`
                                    flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-all duration-300
                                    ${pagination.hasNextPage
                                        ? 'bg-card text-muted-foreground hover:bg-accent hover:text-accent-foreground border border-border'
                                        : 'bg-muted text-muted-foreground/60 cursor-not-allowed border border-border'
                                    }
                                `}
                            >
                                <span className="hidden sm:inline">{t.publicPage.pagination.next}</span>
                                <ChevronRight className="w-4 h-4" />
                            </button>
                        </div>
                    )}
                </div>
            </div>
            {/* Footer */}
            <Footer t={t.footer} variant="transparent" />
            {/* 回到顶部按钮 */}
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
