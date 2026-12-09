'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Trash2, Pencil, ArrowLeft, CheckSquare, Square, Globe } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { useLanguage } from '@/contexts/LanguageContext';
import { useTeam } from '@/contexts/team-context';
import { apiClient } from '@/lib/api-client';

const CATEGORY_NAMES = { general: '通用', role: '角色', content: '内容创作', tech: '技术开发', education: '教育学习', business: '商业分析', lifestyle: '生活方式', other: '其他' };

function TagsSkeleton() {
  const { t } = useLanguage();
  if (!t?.tagsPage) return null;
  return (
    <div className="max-w-5xl mx-auto p-4 animate-pulse">
      <div className="h-8 bg-gray-200 rounded w-1/4 mb-6 dark:bg-muted" />
      <div className="flex justify-between items-center mb-6">
        <div className="h-8 bg-gray-200 rounded w-1/3 dark:bg-muted" />
        <div className="h-10 bg-gray-200 rounded w-24 dark:bg-muted" />
      </div>
      <div className="space-y-8">
        {[0, 1].map((s) => (
          <div key={s}>
            <div className="h-6 bg-gray-200 rounded w-1/5 mb-4 dark:bg-muted" />
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {[0, 1, 2, 3].map((i) => <div key={i} className="h-10 bg-gray-200 rounded dark:bg-muted" />)}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function TagsPage() {
  const router = useRouter();
  const { t } = useLanguage();
  const { activeTeamId } = useTeam();
  const [tagsData, setTagsData] = useState({ team: [], personal: [], public: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [confirmState, setConfirmState] = useState(null);
  const [editingTag, setEditingTag] = useState(null);
  const [selectedTags, setSelectedTags] = useState(new Set());
  const [isBatchMode, setIsBatchMode] = useState(false);
  const teamOpts = activeTeamId ? { teamId: activeTeamId } : {};

  const fetchTags = useCallback(async () => {
    try {
      setLoading(true);
      const data = await apiClient.getTags(activeTeamId ? { teamId: activeTeamId } : {});
      setTagsData({
        team: Array.isArray(data?.team) ? data.team : [],
        personal: Array.isArray(data?.personal) ? data.personal : [],
        public: Array.isArray(data?.public) ? data.public : [],
      });
    } catch (err) {
      setError(err.message || t?.tagsPage?.fetchError || 'Failed to fetch tags');
    } finally {
      setLoading(false);
    }
  }, [t, activeTeamId]);

  useEffect(() => { fetchTags(); }, [fetchTags]);

  if (!t?.tagsPage || loading) return <TagsSkeleton />;
  const tp = t.tagsPage;
  const editableTags = activeTeamId ? tagsData.team : tagsData.personal;
  const publicTags = tagsData.public;

  const showTransientError = (msg) => { setError(msg); setTimeout(() => setError(''), 3000); };

  const runAction = async (fn, fallbackErr) => {
    try { await fn(); fetchTags(); } catch (err) { showTransientError(err.message || fallbackErr); }
  };

  const handleConfirmDelete = () => {
    if (!confirmState) return;
    const isBatch = confirmState.type === 'batch';
    runAction(async () => {
      if (isBatch) {
        await apiClient.deleteTags(Array.from(selectedTags), teamOpts);
        setSelectedTags(new Set());
        setIsBatchMode(false);
      } else {
        await apiClient.deleteTag(confirmState.id, teamOpts);
      }
      setConfirmState(null);
    }, isBatch ? tp.batchDeleteError : tp.deleteError);
  };

  const handleConfirmEdit = () => {
    if (!editingTag) return;
    runAction(async () => {
      await apiClient.updateTag(editingTag.id, { name: editingTag.name }, teamOpts);
      setEditingTag(null);
    }, tp.updateError);
  };

  const toggleTagSelection = (tagId) => setSelectedTags((prev) => {
    const next = new Set(prev);
    next.has(tagId) ? next.delete(tagId) : next.add(tagId);
    return next;
  });

  const publicTagsByCategory = publicTags.reduce((groups, tag) => {
    (groups[tag.category || 'general'] ||= []).push(tag);
    return groups;
  }, {});

  const sectionTitle = activeTeamId ? (tp.teamTagsTitle || '团队标签') : (tp.privateTagsTitle || '我的标签');
  const emptyLabel = activeTeamId ? (tp.noTeamTags || '暂无团队标签，点击右上角创建新标签') : (tp.noPrivateTags || '暂无个人标签，点击右上角创建新标签');
  const badgeLabel = activeTeamId ? (tp.teamTagBadge || '团队') : (tp.privateTagBadge || '个人');
  const badgeClass = activeTeamId ? 'bg-blue-50 text-blue-600 dark:bg-blue-950/30 dark:text-blue-300' : 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/30 dark:text-indigo-300';

  return (
    <div className="max-w-5xl mx-auto p-4">
      <div className="flex items-center gap-2 mb-4">
        <button onClick={() => router.push('/prompts')} className="py-2 hover:bg-gray-100 rounded-full transition-colors flex items-center gap-2 dark:hover:bg-muted">
          <ArrowLeft className="w-5 h-5" />
          <span className="text-sm text-gray-500 dark:text-muted-foreground">{tp.backToList}</span>
        </button>
      </div>
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold">{tp.title}</h1>
        <div className="flex items-center gap-2">
          {isBatchMode ? (
            <>
              <span className="text-sm text-gray-600 dark:text-muted-foreground">{tp.selectedCount.replace('{count}', selectedTags.size)}</span>
              <button onClick={() => { setIsBatchMode(false); setSelectedTags(new Set()); }} className="px-4 py-2 text-gray-600 hover:text-gray-800 transition-colors dark:text-muted-foreground dark:hover:text-foreground">{tp.cancel}</button>
              <button onClick={() => selectedTags.size > 0 && setConfirmState({ type: 'batch' })} disabled={selectedTags.size === 0} className="px-4 py-2 bg-red-600 text-white rounded-md hover:bg-red-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed">{tp.batchDelete}</button>
            </>
          ) : (
            <>
              {editableTags.length > 0 && (
                <button onClick={() => setIsBatchMode(true)} className="px-4 py-2 text-gray-600 hover:text-gray-800 transition-colors dark:text-muted-foreground dark:hover:text-foreground">{tp.selectMode || '批量管理'}</button>
              )}
              <Link href="/tags/new" className="px-4 py-2 bg-indigo-600 text-white rounded-md hover:bg-indigo-700 transition-colors">{tp.newTagButton}</Link>
            </>
          )}
        </div>
      </div>
      {error && <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded mb-4 dark:bg-red-950/30 dark:text-red-300">{error}</div>}

      <div className="space-y-8">
        {publicTags.length > 0 && (
          <div className="bg-gradient-to-br from-blue-50/50 to-indigo-50/50 rounded-xl p-6 border border-blue-100 dark:border-blue-800 dark:from-blue-950/30 dark:to-indigo-950/30">
            <div className="flex items-center gap-2 mb-4">
              <Globe className="w-5 h-5 text-blue-600 dark:text-blue-300" />
              <h2 className="text-xl font-semibold text-gray-800 dark:text-foreground">{tp.publicTagsTitle || '公共标签'}</h2>
              <span className="text-xs text-gray-500 bg-white px-2 py-1 rounded-full border dark:text-muted-foreground dark:bg-card">{tp.publicTagDescription || '所有用户都可以使用'}</span>
            </div>
            <div className="space-y-4">
              {Object.entries(publicTagsByCategory).map(([category, tags]) => (
                <div key={category}>
                  <h3 className="text-sm font-medium text-gray-500 mb-2 dark:text-muted-foreground">{CATEGORY_NAMES[category] || category}</h3>
                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                    {tags.map((tag) => (
                      <div key={tag.id} className="group relative bg-white rounded-lg px-4 py-2 border border-gray-200 hover:border-blue-300 hover:shadow-sm transition-all dark:bg-card dark:border-border dark:hover:border-blue-800" title={tag.description || tag.name}>
                        <div className="inline-flex items-center">
                          <span className="text-sm font-medium text-gray-700 dark:text-foreground">{tag.name}</span>
                          <span className="ml-2 px-2 py-0.5 text-[10px] font-medium bg-blue-50 text-blue-600 rounded-full dark:bg-blue-950/30 dark:text-blue-300">{tp.publicTagBadge || '公共'}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-semibold">{sectionTitle}</h2>
            {isBatchMode && editableTags.length > 0 && (
              <button onClick={() => setSelectedTags(selectedTags.size === editableTags.length ? new Set() : new Set(editableTags.map((tag) => tag.id)))} className="text-sm text-indigo-600 hover:text-indigo-800 transition-colors dark:text-indigo-300">
                {selectedTags.size === editableTags.length ? tp.deselectAll : tp.selectAll}
              </button>
            )}
          </div>
          {editableTags.length === 0 ? (
            <div className="text-center text-gray-500 py-8 bg-gray-50 rounded-lg dark:text-muted-foreground dark:bg-muted">{emptyLabel}</div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {editableTags.map((tag) => (
                <div
                  key={tag.id}
                  onClick={() => isBatchMode && toggleTagSelection(tag.id)}
                  className={`group relative bg-gray-50 rounded-lg px-4 py-2 border transition-colors dark:bg-muted ${
                    isBatchMode && selectedTags.has(tag.id)
                      ? 'border-indigo-500 bg-indigo-50 cursor-pointer dark:bg-indigo-950/30'
                      : `border-gray-200 hover:border-indigo-300 dark:border-border dark:hover:border-indigo-800 ${isBatchMode ? 'cursor-pointer' : ''}`
                  }`}
                >
                  <div className="inline-flex items-center">
                    {isBatchMode && (
                      <span className="mr-2">
                        {selectedTags.has(tag.id) ? <CheckSquare className="w-4 h-4 text-indigo-600 dark:text-indigo-300" /> : <Square className="w-4 h-4 text-gray-400 dark:text-muted-foreground" />}
                      </span>
                    )}
                    <span className="text-sm font-medium text-gray-700 dark:text-foreground">{tag.name}</span>
                    <span className={`ml-2 px-2 py-0.5 text-[10px] font-medium rounded-full ${badgeClass}`}>{badgeLabel}</span>
                  </div>
                  {!isBatchMode && (
                    <div className="absolute right-2 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1">
                      <button onClick={(e) => { e.stopPropagation(); setEditingTag({ id: tag.id, name: tag.name }); }} className="p-1.5 hover:bg-gray-100 rounded-full dark:hover:bg-muted"><Pencil className="w-4 h-4 text-gray-500 dark:text-muted-foreground" /></button>
                      <button onClick={(e) => { e.stopPropagation(); setConfirmState({ type: 'single', id: tag.id }); }} className="p-1.5 hover:bg-gray-100 rounded-full dark:hover:bg-muted"><Trash2 className="w-4 h-4 text-red-500 dark:text-red-300" /></button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <Dialog open={Boolean(confirmState)} onOpenChange={(open) => !open && setConfirmState(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{confirmState?.type === 'batch' ? tp.batchDeleteConfirmTitle : tp.deleteConfirmTitle}</DialogTitle></DialogHeader>
          <p className="py-2 text-sm text-muted-foreground">{confirmState?.type === 'batch' ? tp.batchDeleteConfirmDescription.replace('{count}', selectedTags.size) : tp.deleteConfirmDescription}</p>
          <DialogFooter>
            <button onClick={() => setConfirmState(null)} className="px-4 py-2 text-gray-500 hover:text-gray-700 dark:text-muted-foreground dark:hover:text-foreground">{tp.cancel}</button>
            <button onClick={handleConfirmDelete} className="px-4 py-2 bg-red-600 text-white rounded-md hover:bg-red-700">{tp.delete}</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(editingTag)} onOpenChange={(open) => !open && setEditingTag(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{tp.editModalTitle}</DialogTitle></DialogHeader>
          <div className="py-2">
            <Input value={editingTag?.name || ''} onChange={(e) => setEditingTag((prev) => ({ ...prev, name: e.target.value }))} placeholder={tp.editPlaceholder} className="w-full" />
          </div>
          <DialogFooter>
            <button onClick={() => setEditingTag(null)} className="px-4 py-2 text-gray-500 hover:text-gray-700 dark:text-muted-foreground dark:hover:text-foreground">{tp.cancel}</button>
            <button onClick={handleConfirmEdit} className="px-4 py-2 bg-indigo-600 text-white rounded-md hover:bg-indigo-700">{tp.save}</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
