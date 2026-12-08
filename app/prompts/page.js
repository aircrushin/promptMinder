'use client';
import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Pagination } from '@/components/ui/pagination';
import { useToast } from '@/hooks/use-toast';
import { useLanguage } from '@/contexts/LanguageContext';
import { useTeam } from '@/contexts/team-context';
import { useUser } from '@clerk/nextjs';
import * as VisuallyHidden from '@radix-ui/react-visually-hidden';
import { apiClient } from '@/lib/api-client';
import { useClipboard } from '@/lib/clipboard';
import { debounce } from '@/lib/debounce-utils';
import { PromptGrid, PromptGridSkeleton } from '@/components/prompt/PromptGrid';
import { NewPromptDialog } from '@/components/prompt/NewPromptDialog';
import { normalizeTagOptions, OptimizePreviewModal, usePromptOptimizer } from '@/components/prompt/PromptOptimizeModal';
import { OnboardingDialog } from '@/components/prompt/OnboardingDialog';
import { VersionHistoryDialog } from '@/components/prompt/VersionHistoryDialog';
import { Search, Tags, Heart, PlusCircle } from 'lucide-react';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

const TagFilter = dynamic(() => import('@/components/prompt/TagFilter'), {
  loading: () => <Skeleton className="h-10 w-32" />,
  ssr: false,
});

const ONBOARDING_STORAGE_PREFIX = 'promptminder:onboarding:v1';
const DEFAULT_PROMPT_VERSION = '1.0.0';
const DEFAULT_PAGINATION = { page: 1, limit: 20, total: 0, totalPages: 0 };
const DEFAULT_NEW_PROMPT = { title: '', content: '', description: '', tags: 'Chatbot', version: DEFAULT_PROMPT_VERSION, cover_img: '' };

const normalizePrompt = (prompt) => ({
  ...prompt,
  version: prompt.version || '1.0',
  cover_img: prompt.cover_img || '/default-cover.jpg',
  tags: Array.isArray(prompt.tags) ? prompt.tags : (prompt.tags || '').split(',').filter(Boolean),
});

function groupPromptsByTitle(promptList) {
  const groups = promptList.reduce((acc, prompt) => {
    const key = prompt.lineage_id || prompt.title || 'Untitled';
    (acc[key] ||= []).push(prompt);
    return acc;
  }, {});
  return Object.entries(groups).map(([, versions]) => ({
    title: versions[0]?.title || 'Untitled',
    versions: [...versions].sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()),
  }));
}

const getTeamOptions = (activeTeamId) => (activeTeamId ? { teamId: activeTeamId } : {});

export default function PromptsPage() {
  const { t, language } = useLanguage();
  const { user } = useUser();
  const { activeTeamId, isPersonal, activeMembership } = useTeam();
  const { toast } = useToast();
  const { copy } = useClipboard();
  const router = useRouter();

  const [prompts, setPrompts] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedTags, setSelectedTags] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [promptToDelete, setPromptToDelete] = useState(null);
  const [selectedVersions, setSelectedVersions] = useState(null);
  const [restoringVersionId, setRestoringVersionId] = useState(null);
  const [showNewPromptDialog, setShowNewPromptDialog] = useState(false);
  const [showOnboardingDialog, setShowOnboardingDialog] = useState(false);
  const [onboardingTab, setOnboardingTab] = useState('role');
  const [isImportingConversation, setIsImportingConversation] = useState(false);
  const [newPrompt, setNewPrompt] = useState({ ...DEFAULT_NEW_PROMPT });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [tagOptions, setTagOptions] = useState([]);
  const [activeTab, setActiveTab] = useState('all');
  const [favoriteStatus, setFavoriteStatus] = useState({});
  const [favorites, setFavorites] = useState([]);
  const [favoritesLoading, setFavoritesLoading] = useState(false);
  const [favoritesPagination, setFavoritesPagination] = useState({ ...DEFAULT_PAGINATION });
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [pagination, setPagination] = useState({ ...DEFAULT_PAGINATION });

  const debouncedSearch = useMemo(() => debounce((value) => {
    setSearchQuery(value);
    setCurrentPage(1);
  }, 300), []);

  useEffect(() => () => debouncedSearch.cancel?.(), [debouncedSearch]);

  const fetchPrompts = useCallback(async () => {
    try {
      setIsLoading(true);
      const params = {
        page: currentPage,
        limit: pageSize,
        ...(selectedTags.length > 0 && { tag: selectedTags[0] }),
        ...(searchQuery.trim() && { search: searchQuery.trim() }),
      };
      const data = await apiClient.getPrompts(params, getTeamOptions(activeTeamId));
      if (data.prompts) {
        setPrompts(data.prompts.map(normalizePrompt));
        setPagination(data.pagination);
      } else {
        setPrompts(data.map(normalizePrompt));
      }
    } catch (error) {
      console.error('Error fetching prompts:', error);
      toast({ title: '获取失败', description: error.message || '无法获取提示词列表', variant: 'destructive' });
    } finally {
      setIsLoading(false);
    }
  }, [activeTeamId, currentPage, pageSize, searchQuery, selectedTags, toast]);

  const handleCopy = useCallback((content) => copy(content), [copy]);
  const handleDelete = useCallback((id) => { setPromptToDelete(id); setDeleteDialogOpen(true); }, []);

  const confirmDelete = useCallback(async () => {
    if (!t?.promptsPage) return;
    try {
      await apiClient.deletePrompt(promptToDelete, getTeamOptions(activeTeamId));
      fetchPrompts();
      setDeleteDialogOpen(false);
      toast({ description: t.promptsPage.deleteSuccess, duration: 2000 });
    } catch (error) {
      console.error('Error deleting prompt:', error);
      toast({ variant: 'destructive', description: error.message || t.promptsPage.deleteError, duration: 2000 });
    }
  }, [promptToDelete, toast, t?.promptsPage, fetchPrompts, activeTeamId]);

  const handlePageChange = useCallback((page) => setCurrentPage(page), []);
  const handlePageSizeChange = useCallback((size) => { setPageSize(size); setCurrentPage(1); }, []);

  const allTags = useMemo(() => [...new Set(prompts.flatMap((p) => (Array.isArray(p.tags) ? p.tags : [])))], [prompts]);
  const groupedPrompts = useMemo(() => groupPromptsByTitle(prompts), [prompts]);
  const groupedFavorites = useMemo(() => groupPromptsByTitle(favorites), [favorites]);
  const favoriteMapInFavoritesTab = useMemo(() => Object.fromEntries(favorites.map((p) => [p.id, true])), [favorites]);

  const handleShare = useCallback(async (id) => {
    if (!t?.promptsPage) return;
    try {
      await apiClient.sharePrompt(id, getTeamOptions(activeTeamId));
      await copy(`${window.location.origin}/share/${id}`);
    } catch (error) {
      console.error('Error sharing prompt:', error);
      toast({ variant: 'destructive', description: error.message || t.promptsPage.shareError, duration: 2000 });
    }
  }, [copy, toast, t?.promptsPage, activeTeamId]);

  const handleOpenPrompt = useCallback((id) => router.push(`/prompts/${id}`), [router]);
  const handleCreateNewVersion = useCallback(() => {
    if (selectedVersions?.length) router.push(`/prompts/${selectedVersions[0].id}/edit`);
  }, [router, selectedVersions]);

  const handleRestoreVersion = useCallback(async (version) => {
    if (!version?.id || !t?.promptsPage) return;
    setRestoringVersionId(version.id);
    try {
      const result = await apiClient.restorePromptVersion(version.id, getTeamOptions(activeTeamId));
      setSelectedVersions(null);
      if (result?.mode === 'approval_required' && result?.change_request?.id) {
        toast({ description: t.promptsPage.restorePendingApproval || '恢复请求已提交审批', duration: 2000 });
        router.push(`/prompts/reviews/${result.change_request.id}`);
        return;
      }
      await fetchPrompts();
      const newVersion = result?.prompt?.version || result?.proposed_version || '';
      toast({ description: (t.promptsPage.restoreSuccess || '已恢复为新版本 v{version}').replace('{version}', newVersion), duration: 2000 });
      if (result?.prompt?.id) router.push(`/prompts/${result.prompt.id}`);
    } catch (error) {
      console.error('Error restoring prompt version:', error);
      toast({ variant: 'destructive', description: error.message || t.promptsPage.restoreError || '恢复失败，请重试', duration: 2000 });
    } finally {
      setRestoringVersionId(null);
    }
  }, [activeTeamId, fetchPrompts, router, t?.promptsPage, toast]);

  const handleCreatePrompt = useCallback(async () => {
    if (!t?.promptsPage) return;
    if (!newPrompt.title.trim() || !newPrompt.content.trim()) {
      toast({ variant: 'destructive', description: t.promptsPage.createValidation, duration: 2000 });
      return;
    }
    setIsSubmitting(true);
    try {
      const now = new Date().toISOString();
      const result = await apiClient.createPrompt({
        ...newPrompt,
        id: crypto.randomUUID(),
        created_at: now,
        updated_at: now,
        is_public: newPrompt.is_public ?? true,
      }, getTeamOptions(activeTeamId));
      setShowNewPromptDialog(false);
      if (result?.mode === 'approval_required' && result?.change_request?.id) {
        toast({ description: t.promptsPage.createPendingApproval || '已提交审批请求', duration: 2000 });
        router.push(`/prompts/reviews/${result.change_request.id}`);
      } else {
        fetchPrompts();
        setNewPrompt({ ...DEFAULT_NEW_PROMPT });
        toast({ description: t.promptsPage.createSuccess, duration: 2000 });
      }
    } catch (error) {
      console.error('Error creating prompt:', error);
      toast({ variant: 'destructive', description: error.message || t.promptsPage.createError, duration: 2000 });
    } finally {
      setIsSubmitting(false);
    }
  }, [newPrompt, toast, t?.promptsPage, fetchPrompts, activeTeamId, router]);

  const markOnboardingCompleted = useCallback(() => {
    if (typeof window !== 'undefined' && user?.id) {
      window.localStorage.setItem(`${ONBOARDING_STORAGE_PREFIX}:${user.id}`, 'done');
    }
  }, [user?.id]);

  const handleOnboardingOpenChange = useCallback((open) => {
    setShowOnboardingDialog(open);
    if (!open) markOnboardingCompleted();
  }, [markOnboardingCompleted]);

  const applyDraftToNewPrompt = useCallback((draft) => {
    setNewPrompt({ ...DEFAULT_NEW_PROMPT, ...draft });
    setShowOnboardingDialog(false);
    markOnboardingCompleted();
    setShowNewPromptDialog(true);
  }, [markOnboardingCompleted]);

  const handleApplyRoleTemplate = useCallback((roleTemplate) => {
    const tags = Array.isArray(roleTemplate?.tags) ? roleTemplate.tags.join(',') : roleTemplate?.tags || 'Chatbot';
    applyDraftToNewPrompt({
      title: roleTemplate?.promptTitle || roleTemplate?.title || '',
      content: roleTemplate?.promptContent || '',
      description: roleTemplate?.promptDescription || roleTemplate?.description || '',
      tags,
    });
  }, [applyDraftToNewPrompt]);

  const handleImportConversation = useCallback(async ({ source, conversation }) => {
    if (!conversation?.trim() || conversation.trim().length < 20) {
      toast({ variant: 'destructive', description: t?.promptsPage?.onboarding?.validationConversation || '请先粘贴至少 20 个字符的对话内容', duration: 2000 });
      return;
    }
    setIsImportingConversation(true);
    try {
      return await apiClient.importConversationToPrompt({ source, conversation, language });
    } catch (error) {
      console.error('Error importing conversation:', error);
      toast({ variant: 'destructive', description: error.message || t?.promptsPage?.onboarding?.importError || '导入失败，请稍后重试', duration: 2000 });
    } finally {
      setIsImportingConversation(false);
    }
  }, [language, t?.promptsPage?.onboarding, toast]);

  const handleApplyConversationDraft = useCallback((draft) => {
    applyDraftToNewPrompt({ title: draft.title, description: draft.description, content: draft.content, tags: draft.tags, is_public: false });
  }, [applyDraftToNewPrompt]);

  const handleCreateTag = useCallback(async (inputValue) => {
    try {
      await apiClient.createTag({ name: inputValue, scope: activeTeamId ? 'team' : 'personal' }, getTeamOptions(activeTeamId));
      const newOption = { value: inputValue, label: inputValue };
      setTagOptions((prev) => [...prev, newOption]);
      return newOption;
    } catch (error) {
      console.error('Error creating new tag:', error);
      toast({ variant: 'destructive', description: error.message || '创建标签失败', duration: 2000 });
      return null;
    }
  }, [toast, activeTeamId]);

  const updateNewPromptField = useCallback((field, value) => setNewPrompt((prev) => ({ ...prev, [field]: value })), []);

  const handleOptimizeError = useCallback((error) => {
    console.error('Optimization error:', error);
    toast({ variant: 'destructive', description: error.message || t?.promptsPage?.optimizeRetry, duration: 2000 });
  }, [t?.promptsPage?.optimizeRetry, toast]);

  const optimizer = usePromptOptimizer({ onError: handleOptimizeError });
  const handleOptimize = useCallback(() => { if (t?.promptsPage) optimizer.optimize(newPrompt.content); }, [newPrompt.content, optimizer, t?.promptsPage]);
  const applyOptimizedContent = useCallback(() => {
    setNewPrompt((prev) => ({ ...prev, content: optimizer.optimizedContent }));
    optimizer.setOptimizedContent('');
    optimizer.setShowOptimizeModal(false);
  }, [optimizer]);

  const fetchFavorites = useCallback(async () => {
    try {
      setFavoritesLoading(true);
      const data = await apiClient.getFavorites({ page: favoritesPagination.page, limit: favoritesPagination.limit });
      if (data.prompts) {
        setFavorites(data.prompts.map(normalizePrompt));
        setFavoritesPagination(data.pagination);
      }
    } catch (error) {
      console.error('Error fetching favorites:', error);
    } finally {
      setFavoritesLoading(false);
    }
  }, [favoritesPagination.page, favoritesPagination.limit]);

  const checkFavoriteStatus = useCallback(async (promptIds) => {
    if (!promptIds?.length) return;
    try {
      const { favorites: map } = await apiClient.checkFavorites(promptIds);
      setFavoriteStatus((prev) => ({ ...prev, ...map }));
    } catch (error) {
      console.error('Error checking favorites:', error);
    }
  }, []);

  const handleToggleFavorite = useCallback(async (promptId, currentStatus) => {
    if (!t?.favorites) return;
    setFavoriteStatus((prev) => ({ ...prev, [promptId]: !currentStatus }));
    let removedPrompt = null;
    let removedIndex = -1;
    if (currentStatus && activeTab === 'favorites') {
      removedIndex = favorites.findIndex((p) => p.id === promptId);
      if (removedIndex !== -1) removedPrompt = favorites[removedIndex];
      setFavorites((prev) => prev.filter((p) => p.id !== promptId));
      setFavoritesPagination((prev) => ({ ...prev, total: Math.max(0, prev.total - 1) }));
    }
    try {
      await (currentStatus ? apiClient.removeFavorite(promptId) : apiClient.addFavorite(promptId));
      toast({ description: currentStatus ? t.favorites.removeSuccess : t.favorites.addSuccess, duration: 2000 });
    } catch (error) {
      console.error('Error toggling favorite:', error);
      setFavoriteStatus((prev) => ({ ...prev, [promptId]: currentStatus }));
      if (removedPrompt && activeTab === 'favorites') {
        setFavorites((prev) => { const next = [...prev]; next.splice(removedIndex, 0, removedPrompt); return next; });
        setFavoritesPagination((prev) => ({ ...prev, total: prev.total + 1 }));
      }
      toast({ variant: 'destructive', description: currentStatus ? t.favorites.removeError : t.favorites.addError, duration: 2000 });
    }
  }, [toast, t?.favorites, activeTab, favorites]);

  const handleToggleSubscription = useCallback(async (promptId, currentStatus) => {
    if (!activeTeamId) {
      toast({ variant: 'destructive', description: t?.promptsPage?.subscriptionTeamOnly || '仅团队空间支持订阅', duration: 2000 });
      return;
    }
    const setSub = (val) => {
      const mapFn = (prev) => prev.map((item) => (item.id === promptId ? { ...item, is_subscribed: val } : item));
      setPrompts(mapFn);
      setFavorites(mapFn);
    };
    setSub(!currentStatus);
    try {
      await (currentStatus ? apiClient.unsubscribePrompt(promptId, { teamId: activeTeamId }) : apiClient.subscribePrompt(promptId, { teamId: activeTeamId }));
      toast({ description: currentStatus ? (t?.promptsPage?.unsubscribeSuccess || '已取消订阅') : (t?.promptsPage?.subscribeSuccess || '已订阅变更通知'), duration: 2000 });
    } catch (error) {
      console.error('Error toggling subscription:', error);
      setSub(currentStatus);
      toast({
        variant: 'destructive',
        description: error.message || (currentStatus ? t?.promptsPage?.unsubscribeError || '取消订阅失败' : t?.promptsPage?.subscribeError || '订阅失败'),
        duration: 2000,
      });
    }
  }, [activeTeamId, t?.promptsPage, toast]);

  useEffect(() => { fetchPrompts(); }, [fetchPrompts]);
  useEffect(() => { if (activeTab === 'favorites') fetchFavorites(); }, [activeTab, fetchFavorites]);
  useEffect(() => { if (prompts.length > 0) checkFavoriteStatus(prompts.map((p) => p.id)); }, [prompts, checkFavoriteStatus]);
  useEffect(() => { setCurrentPage(1); }, [selectedTags, activeTeamId]);
  useEffect(() => {
    apiClient.getTags(getTeamOptions(activeTeamId))
      .then((data) => setTagOptions(normalizeTagOptions(data, { includePublic: true })))
      .catch((error) => {
        console.error('Error fetching tags:', error);
        toast({ title: '获取标签失败', description: error.message || '无法获取标签列表', variant: 'destructive' });
      });
  }, [toast, activeTeamId]);

  useEffect(() => {
    if (typeof window === 'undefined' || !user?.id || isLoading || activeTab !== 'all' || searchQuery.trim() || selectedTags.length > 0 || (pagination?.total || 0) > 0) return;
    if (window.localStorage.getItem(`${ONBOARDING_STORAGE_PREFIX}:${user.id}`) !== 'done') setShowOnboardingDialog(true);
  }, [activeTab, isLoading, pagination?.total, searchQuery, selectedTags, user?.id]);

  if (!t) return null;
  const tp = t.promptsPage;
  const isFav = activeTab === 'favorites';
  const loading = isFav ? favoritesLoading : isLoading;
  const activeGroups = isFav ? groupedFavorites : groupedPrompts;
  const activePagination = isFav ? favoritesPagination : pagination;
  const activeFavorites = isFav ? favoriteMapInFavoritesTab : favoriteStatus;

  return (
    <div className="min-h-[80vh] bg-white pb-24 sm:pb-0 dark:bg-card">
      <div className="container px-4 py-6 sm:py-12 mx-auto max-w-7xl">
        <div className="space-y-6 sm:space-y-8">
          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full space-y-6 sm:space-y-8">
            <div className="flex flex-col space-y-6">
              <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4">
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">{tp.title}</h1>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-2 px-4 py-2 bg-secondary/30 rounded-lg">
                    <span className="text-sm font-medium text-secondary-foreground">
                      {tp.totalPrompts.replace('{count}', pagination.total.toString())}
                    </span>
                  </div>
                  {!isPersonal && activeTeamId && (
                    <>
                      <Button asChild variant="outline" className="whitespace-nowrap"><Link href="/teams">{tp.manageTeam}</Link></Button>
                      <Button asChild variant="outline" className="whitespace-nowrap"><Link href="/prompts/reviews">{tp.reviewCenter || '审批工作台'}</Link></Button>
                    </>
                  )}
                  {!isLoading && (
                    <Button variant="outline" onClick={() => { setOnboardingTab('import'); setShowOnboardingDialog(true); }} className="whitespace-nowrap">
                      {tp?.onboarding?.importFromChat || '从对话提炼'}
                    </Button>
                  )}
                </div>
              </div>

              <div className="flex flex-col gap-3 sm:gap-4 lg:flex-row lg:items-center justify-between">
                <div className="relative w-full sm:w-[320px]">
                  <div className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground"><Search className="h-4 w-4" /></div>
                  <Input type="search" onChange={(e) => debouncedSearch(e.target.value)} placeholder={tp.searchPlaceholder} className="w-full h-11 pl-9 pr-4 transition-all duration-200 ease-in-out border rounded-lg focus-visible:ring-2 focus-visible:ring-primary/30 focus-visible:border-primary" />
                </div>
                <TabsList className="h-11 w-full sm:w-auto p-1 bg-secondary/20 grid grid-cols-2 sm:inline-flex">
                  <TabsTrigger value="all" className="gap-2 h-9"><Tags className="h-3.5 w-3.5" /><span className="text-sm font-medium">{tp.title}</span></TabsTrigger>
                  <TabsTrigger value="favorites" className="gap-2 h-9"><Heart className="h-3.5 w-3.5" /><span className="text-sm font-medium">{t.favorites?.title || '收藏夹'}</span></TabsTrigger>
                </TabsList>
              </div>

              {!isLoading && (
                <div className="flex flex-col gap-3 md:flex-row md:items-center md:gap-4">
                  <TagFilter allTags={allTags} selectedTags={selectedTags} onTagSelect={setSelectedTags} className="touch-manipulation w-full md:w-auto" t={t} />
                  <Button variant="outline" asChild><Link href="/prompts/skills">{t.workspaceSkills.title}</Link></Button>
                  <Button asChild variant="outline" className="group h-9 px-2.5 self-stretch sm:self-start md:self-auto md:h-8 md:px-2">
                    <Link href="/tags">
                      <Tags className="mr-2 h-3.5 w-3.5 md:h-3 md:w-3 group-hover:text-primary transition-colors" />
                      <span className="text-xs md:text-[11px] group-hover:text-primary transition-colors">{tp.manageTags}</span>
                    </Link>
                  </Button>
                </div>
              )}
            </div>

            <div className="w-full">
              {loading ? (
                <div className="mt-8"><PromptGridSkeleton /></div>
              ) : isFav && favorites.length === 0 ? (
                <div className="mt-8 flex flex-col items-center justify-center py-16 text-center">
                  <div className="bg-secondary/30 p-4 rounded-full mb-4"><Heart className="h-12 w-12 text-muted-foreground" /></div>
                  <h3 className="text-lg font-medium text-foreground mb-2">{t.favorites?.empty || '暂无收藏的提示词'}</h3>
                  <p className="text-sm text-muted-foreground max-w-md">{t.favorites?.emptyDescription || '点击提示词卡片上的收藏按钮来收藏喜欢的提示词'}</p>
                </div>
              ) : (
                <>
                  <PromptGrid
                    groups={activeGroups} onCreatePrompt={() => setShowNewPromptDialog(true)} onCopyPrompt={handleCopy}
                    onSharePrompt={handleShare} onDeletePrompt={handleDelete} onOpenVersions={setSelectedVersions}
                    onOpenPrompt={handleOpenPrompt} onToggleFavorite={handleToggleFavorite} onToggleSubscription={handleToggleSubscription}
                    favoriteStatus={activeFavorites} translations={t} user={user} role={activeMembership?.role} isPersonal={isPersonal}
                  />
                  {activePagination.totalPages > 1 && (
                    <div className="mt-6 sm:mt-8 flex justify-center">
                      <Pagination
                        currentPage={activePagination.page} totalPages={activePagination.totalPages} total={activePagination.total}
                        pageSize={activePagination.limit}
                        onPageChange={isFav ? (page) => setFavoritesPagination((p) => ({ ...p, page })) : handlePageChange}
                        onPageSizeChange={isFav ? (limit) => setFavoritesPagination((p) => ({ ...p, limit, page: 1 })) : handlePageSizeChange}
                        showSizeChanger pageSizeOptions={[10, 20, 50]} className="w-full" t={t}
                      />
                    </div>
                  )}
                </>
              )}
            </div>
          </Tabs>
        </div>

        <VersionHistoryDialog
          open={!!selectedVersions} onOpenChange={(open) => !open && setSelectedVersions(null)}
          versions={selectedVersions || []} title={tp.versionHistoryTitle}
          description={selectedVersions?.length ? (tp.versionHistoryDescription || '').replace('{count}', String(selectedVersions.length)) : undefined}
          createNewVersionLabel={tp.createNewVersion} restoreLabel={tp.restoreVersion} restoringLabel={tp.restoringVersion}
          latestLabel={tp.latestVersion} viewDetailsLabel={tp.viewVersionDetails}
          onCreateNewVersion={handleCreateNewVersion} onRestoreVersion={handleRestoreVersion}
          restoringVersionId={restoringVersionId} canRestore={Boolean(user)}
        />

        <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
          <DialogContent className="w-[calc(100vw-1.5rem)] max-w-md sm:max-w-md">
            <VisuallyHidden.Root><DialogTitle>Dialog</DialogTitle></VisuallyHidden.Root>
            <DialogHeader>
              <DialogTitle className="text-xl text-destructive">{tp.deleteConfirmTitle}</DialogTitle>
              <DialogDescription>{tp.deleteConfirmDescription}</DialogDescription>
            </DialogHeader>
            <DialogFooter className="mt-4 flex-col-reverse sm:flex-row gap-2">
              <Button variant="outline" onClick={() => setDeleteDialogOpen(false)} className="h-10 w-full sm:w-auto">{tp.cancel}</Button>
              <Button variant="destructive" onClick={confirmDelete} className="h-10 w-full sm:w-auto">{tp.delete}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <div className="fixed inset-x-4 bottom-4 z-40 sm:hidden">
          <Button onClick={() => setShowNewPromptDialog(true)} className="h-11 w-full shadow-lg shadow-primary/20">
            <PlusCircle className="mr-2 h-4 w-4" />{tp.create}
          </Button>
        </div>

        <NewPromptDialog
          open={showNewPromptDialog} onOpenChange={setShowNewPromptDialog} prompt={newPrompt}
          onFieldChange={updateNewPromptField} onSubmit={handleCreatePrompt} onCancel={() => setShowNewPromptDialog(false)}
          isSubmitting={isSubmitting} isOptimizing={optimizer.isOptimizing} onOptimize={handleOptimize}
          tagOptions={tagOptions} onCreateTag={handleCreateTag} copy={tp}
        />

        <OnboardingDialog
          key={onboardingTab} initialTab={onboardingTab} open={showOnboardingDialog} onOpenChange={handleOnboardingOpenChange}
          copy={tp?.onboarding} isImporting={isImportingConversation} onApplyRole={handleApplyRoleTemplate}
          onImportConversation={handleImportConversation} onApplyDraft={handleApplyConversationDraft}
          onConversationInvalid={() => toast({ variant: 'destructive', description: t?.promptsPage?.onboarding?.validationConversation || '请先粘贴至少 20 个字符的对话内容', duration: 2000 })}
        />

        <OptimizePreviewModal
          open={optimizer.showOptimizeModal}
          onOpenChange={(open) => { optimizer.setShowOptimizeModal(open); if (!open) optimizer.setOptimizedContent(''); }}
          copy={tp} isOptimizing={optimizer.isOptimizing} content={optimizer.optimizedContent}
          onChangeContent={optimizer.setOptimizedContent} onApply={applyOptimizedContent}
          onCancel={() => { optimizer.setShowOptimizeModal(false); optimizer.setOptimizedContent(''); }}
        />
      </div>
    </div>
  );
}
