import { useState, useRef, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { useToast } from '@/hooks/use-toast';
import { apiClient } from '@/lib/api-client';
import { Calendar, Check, ClipboardList, Columns, FlaskConical, Pencil, Plus, Share2, Trash2, X } from 'lucide-react';

const normalizeTags = (tags) => (Array.isArray(tags) ? tags : (tags || '').split(',').map((t) => t.trim()).filter(Boolean));

function HeaderIconButton({ onClick, variant = 'secondary', tooltip, ariaLabel, children }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button onClick={onClick} aria-label={ariaLabel} variant={variant} className="relative overflow-hidden group w-8 h-8 p-0">{children}</Button>
      </TooltipTrigger>
      <TooltipContent><p>{tooltip}</p></TooltipContent>
    </Tooltip>
  );
}

export default function PromptHeader({ prompt, versions, selectedVersion, onVersionChange, onDelete, onPromptUpdate, onAddTag, t, canManage = true, canAddTag = true }) {
  const router = useRouter();
  const { toast } = useToast();
  const [shareSuccess, setShareSuccess] = useState(false);
  const [isEditingDescription, setIsEditingDescription] = useState(false);
  const [editedDescription, setEditedDescription] = useState(prompt.description || '');
  const [isSaving, setIsSaving] = useState(false);
  const [newTag, setNewTag] = useState('');
  const [availableTags, setAvailableTags] = useState([]);
  const [showTagDropdown, setShowTagDropdown] = useState(false);
  const inputRef = useRef(null);
  const tagInputRef = useRef(null);
  const tp = t.promptDetailPage;

  useEffect(() => { if (isEditingDescription) inputRef.current?.focus(); }, [isEditingDescription]);

  useEffect(() => {
    if (!showTagDropdown || availableTags.length > 0) return;
    apiClient.getTags({ includePublic: true }).then((data) => setAvailableTags(data || [])).catch((err) => console.error('Failed to fetch tags:', err));
  }, [showTagDropdown, availableTags.length]);

  const applyPromptUpdate = useCallback(async (patch, { onUpdated, approvalTitle, approvalDesc, successTitle, successDesc, errorDesc }) => {
    try {
      const result = await apiClient.updatePrompt(prompt.id, patch);
      if (result?.mode === 'version_created' && result?.prompt?.id) { router.push(`/prompts/${result.prompt.id}`); return true; }
      if (result?.mode === 'approval_required' && result?.change_request?.id) {
        toast({ title: approvalTitle, description: approvalDesc });
        router.push(`/prompts/reviews/${result.change_request.id}`);
        return true;
      }
      const freshPrompt = await apiClient.getPrompt(prompt.id);
      onUpdated?.({ ...freshPrompt, tags: normalizeTags(freshPrompt.tags) });
      toast({ title: successTitle, description: successDesc });
      return true;
    } catch (error) {
      console.error('Failed to update prompt:', error);
      toast({ title: tp.saveError || '保存失败', description: errorDesc, variant: 'destructive' });
      return false;
    }
  }, [prompt.id, router, toast, tp.saveError]);

  const addTagValue = useCallback(async (rawTag) => {
    const tagValue = rawTag.trim();
    if (!tagValue) { setShowTagDropdown(false); return; }
    const currentTags = normalizeTags(prompt.tags);
    if (currentTags.includes(tagValue)) {
      toast({ title: tp.tagExists || '标签已存在', description: tp.tagExistsDesc || '该标签已添加到提示词' });
      setShowTagDropdown(false);
      return;
    }
    await applyPromptUpdate({ tags: [...currentTags, tagValue].join(',') }, {
      onUpdated: onAddTag,
      approvalTitle: tp.tagSaveSuccess || '已提交审批',
      approvalDesc: tp.tagPendingApproval || '标签变更已提交审批',
      successTitle: tp.tagSaveSuccess || '标签已添加',
      successDesc: tp.tagSaveSuccessDesc || '标签已成功添加到提示词',
      errorDesc: tp.tagSaveErrorDesc || '无法添加标签，请稍后重试',
    });
    setNewTag('');
    setShowTagDropdown(false);
  }, [prompt.tags, toast, tp, applyPromptUpdate, onAddTag]);

  const handleDescriptionSave = async () => {
    if (editedDescription === prompt.description) { setIsEditingDescription(false); return; }
    setIsSaving(true);
    try {
      const ok = await applyPromptUpdate({ description: editedDescription }, {
        onUpdated: onPromptUpdate,
        approvalTitle: tp.descriptionSaveSuccess || '已提交审批',
        approvalDesc: tp.descriptionPendingApproval || '描述变更已提交审批',
        successTitle: tp.descriptionSaveSuccess || '描述已更新',
        successDesc: tp.descriptionSaveSuccessDesc || '提示词描述已成功保存',
        errorDesc: tp.descriptionSaveErrorDesc || '请稍后重试',
      });
      if (ok) setIsEditingDescription(false);
    } finally { setIsSaving(false); }
  };

  const handleShare = async () => {
    try {
      await apiClient.sharePrompt(prompt.id);
      await navigator.clipboard.writeText(`${window.location.origin}/share/${prompt.id}`);
      setShareSuccess(true);
      toast({ title: tp.shareSuccessTitle, description: tp.shareSuccessDescription });
      setTimeout(() => setShareSuccess(false), 2000);
    } catch (err) {
      console.error('Failed to share prompt:', err);
      toast({ title: tp.shareErrorTitle, description: tp.shareErrorDescription, variant: 'destructive' });
    }
  };

  const currentTags = normalizeTags(prompt.tags);
  const shareTooltip = prompt.skill_package ? t.workspaceSkills.share : tp.shareTooltip;

  return (
    <div className="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-3 mb-4">
      <div className="space-y-2">
        <h1 className="text-2xl sm:text-3xl font-bold">{prompt.title}</h1>
        {isEditingDescription ? (
          <div className="flex items-center gap-2">
            <Input ref={inputRef} value={editedDescription} onChange={(e) => setEditedDescription(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') handleDescriptionSave(); else if (e.key === 'Escape') { setEditedDescription(prompt.description || ''); setIsEditingDescription(false); } }} placeholder={tp.descriptionPlaceholder || '输入描述...'} className="h-7 text-xs flex-1" disabled={isSaving} />
            <Button size="icon" variant="ghost" className="h-6 w-6" onClick={handleDescriptionSave} disabled={isSaving}><Check className="h-3 w-3 text-green-600 dark:text-green-300" /></Button>
            <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => { setEditedDescription(prompt.description || ''); setIsEditingDescription(false); }} disabled={isSaving}><X className="h-3 w-3 text-red-600 dark:text-red-300" /></Button>
          </div>
        ) : (
          <div className={`group flex items-center gap-1 ${canManage ? 'cursor-pointer hover:bg-secondary/50 rounded px-1 -mx-1 transition-colors' : ''}`} onClick={() => { if (!canManage) return; setEditedDescription(prompt.description || ''); setIsEditingDescription(true); }}>
            <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2">{prompt.description || (canManage ? (tp.noDescription || '点击添加描述') : '')}</p>
            {canManage && <Pencil className="h-3 w-3 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <div className="flex items-center gap-1"><Calendar className="w-3 h-3" />{new Date(prompt.created_at).toLocaleDateString()}</div>
            <span>•</span>
            <div className="flex items-center gap-1">
              <ClipboardList className="w-3 h-3" />
              {versions.length > 1 ? (
                <Select value={selectedVersion} onValueChange={onVersionChange}>
                  <SelectTrigger className="h-5 text-xs border-none bg-transparent hover:bg-secondary/50 transition-colors"><SelectValue placeholder={tp.selectVersionPlaceholder}>v{prompt.version}</SelectValue></SelectTrigger>
                  <SelectContent>
                    {versions.map((v) => (
                      <SelectItem key={v.id} value={v.id} className="text-xs">v{v.version} ({new Date(v.created_at).toLocaleDateString()}){v.has_skill_package ? ` · ${v.id.slice(0, 8)}` : ''}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : <span>v{prompt.version}</span>}
            </div>
          </div>
          {prompt.tags?.slice(0, 3).map((tag) => (
            <Badge key={tag} variant="secondary" className="bg-primary/5 hover:bg-primary/10 transition-colors duration-200 text-xs px-2 py-0">{tag}</Badge>
          ))}
          {prompt.tags?.length > 3 && <Badge variant="secondary" className="bg-primary/5 hover:bg-primary/10 transition-colors duration-200 text-xs px-2 py-0">+{prompt.tags.length - 3}</Badge>}
          {canManage && canAddTag && (
            <TooltipProvider><Tooltip>
              <TooltipTrigger asChild>
                <Button onClick={() => setShowTagDropdown(!showTagDropdown)} variant="ghost" size="sm" className="h-6 px-1.5 text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors"><Plus className="h-3 w-3" /></Button>
              </TooltipTrigger>
              <TooltipContent><p>{tp.addTagTooltip || '添加标签'}</p></TooltipContent>
            </Tooltip></TooltipProvider>
          )}
          {showTagDropdown && (
            <div className="relative">
              <div className="absolute top-0 left-0 z-50 mt-1 w-48 rounded-md border bg-popover shadow-md">
                <div className="p-1">
                  <Input ref={tagInputRef} value={newTag} onChange={(e) => setNewTag(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addTagValue(newTag); } else if (e.key === 'Escape') { setShowTagDropdown(false); setNewTag(''); } }} placeholder={tp.searchTagPlaceholder || '搜索或创建标签...'} className="h-7 text-xs" />
                </div>
                <div className="max-h-40 overflow-y-auto p-1">
                  {availableTags.filter((tag) => !currentTags.includes(tag.name)).slice(0, 10).map((tag) => (
                    <button key={tag.id} onClick={() => addTagValue(tag.name)} className="w-full text-left text-xs px-2 py-1 rounded hover:bg-accent">{tag.name}</button>
                  ))}
                  {newTag && !availableTags.some((tag) => tag.name === newTag.trim()) && (
                    <button onClick={() => addTagValue(newTag)} className="w-full text-left text-xs px-2 py-1 rounded text-primary hover:bg-accent">
                      <Plus className="h-3 w-3 inline mr-1" />{tp.createNewTag || '创建'} &quot;{newTag.trim()}&quot;
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <TooltipProvider>
        <div className="flex gap-2 shrink-0">
          {versions.length > 1 && <HeaderIconButton onClick={() => router.push(`/prompts/${prompt.id}/diff`)} tooltip={tp.viewDiffTooltip || '查看差异'}><Columns className="w-3 h-3" /></HeaderIconButton>}
          <HeaderIconButton onClick={() => router.push(`/playground?promptId=${prompt.id}`)} tooltip={tp.openInPlaygroundTooltip || '在工作台打开'}><FlaskConical className="w-3 h-3" /></HeaderIconButton>
          <HeaderIconButton onClick={handleShare} ariaLabel={shareTooltip} variant={shareSuccess ? 'success' : 'secondary'} tooltip={shareTooltip}><Share2 className="w-3 h-3" /></HeaderIconButton>
          {canManage && (
            <>
              <HeaderIconButton onClick={() => router.push(`/prompts/${prompt.id}/edit`, { state: { prompt: { ...prompt, tags: currentTags.join(',') } } })} variant="default" tooltip={tp.editTooltip}><Pencil className="w-3 h-3" /></HeaderIconButton>
              <HeaderIconButton onClick={onDelete} variant="destructive" tooltip={tp.deleteTooltip}><Trash2 className="w-3 h-3" /></HeaderIconButton>
            </>
          )}
        </div>
      </TooltipProvider>
    </div>
  );
}
