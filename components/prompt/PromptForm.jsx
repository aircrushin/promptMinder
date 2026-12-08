'use client';
import { Suspense, useCallback, useState } from 'react';
import dynamic from 'next/dynamic';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Loader2, Wand2, Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { getSelectStyles, getSelectTheme } from '@/lib/select-styles';

const MotionDiv = dynamic(() => import('framer-motion').then((m) => m.motion.div), { loading: () => <div className="animate-pulse" />, ssr: false });
const VariableInputs = dynamic(() => import('@/components/prompt/VariableInputs'), { loading: () => <Skeleton className="h-16 w-full" />, ssr: false });
const CreatableSelect = dynamic(() => import('react-select/creatable'), { loading: () => <Skeleton className="h-10 w-full" />, ssr: false });

function Field({ isCompact, children }) {
  return (
    <MotionDiv className="space-y-2" whileHover={!isCompact ? { scale: 1.01 } : undefined} transition={{ duration: 0.2 }}>
      {children}
    </MotionDiv>
  );
}

export function PromptForm({
  prompt, onFieldChange, tagOptions, onCreateTag, onSubmit, onCancel, onOptimize,
  isSubmitting, isOptimizing, errors = {}, copy, mode = 'compact', className,
  afterContent, submitLabel, cancelLabel,
}) {
  const isCompact = mode === 'compact';
  const labelClass = isCompact ? 'text-sm font-medium' : 'text-base';
  const { toast } = useToast();
  const [isGeneratingMeta, setIsGeneratingMeta] = useState(false);

  const handleTagsChange = useCallback((selected) => {
    onFieldChange('tags', selected ? selected.map((o) => o.value).join(',') : '');
  }, [onFieldChange]);

  const handleCreateTagOption = useCallback(async (inputValue) => {
    if (await onCreateTag(inputValue)) {
      onFieldChange('tags', prompt.tags ? `${prompt.tags},${inputValue}` : inputValue);
    }
  }, [onCreateTag, onFieldChange, prompt.tags]);

  const handleGenerateMeta = async () => {
    try {
      setIsGeneratingMeta(true);
      const res = await fetch('/api/generate/meta', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: prompt.content }),
      });
      if (!res.ok) throw new Error((await res.json()).error || '生成失败');
      const data = await res.json();
      if (data.title) onFieldChange('title', data.title);
      if (data.description) onFieldChange('description', data.description);
      toast({ title: '生成成功', description: '标题和描述已自动生成' });
    } catch (error) {
      console.error('生成元数据失败:', error);
      toast({ title: '生成失败', description: error.message || '请稍后重试', variant: 'destructive' });
    } finally {
      setIsGeneratingMeta(false);
    }
  };

  if (!copy) return null;

  const formContent = (
    <>
      <Field isCompact={isCompact}>
        <div className="flex items-center justify-between">
          <Label htmlFor="title" className={labelClass}>{copy.formTitleLabel}<span className="ml-1 text-red-500 dark:text-red-300">*</span></Label>
          {prompt.content?.trim() && (
            <Button type="button" variant="ghost" size="sm" onClick={handleGenerateMeta} disabled={isGeneratingMeta} className="h-9 px-3 text-xs bg-muted hover:bg-muted/80 text-foreground border border-border rounded-md transition-all duration-200 hover:scale-105">
              {isGeneratingMeta ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <Sparkles className="h-3 w-3 mr-1" />}<span>AI生成</span>
            </Button>
          )}
        </div>
        <Input id="title" value={prompt.title} onChange={(e) => onFieldChange('title', e.target.value)} placeholder={copy.formTitlePlaceholder} className={cn(errors.title && 'border-red-500', isCompact && 'focus-visible:ring-primary/30')} required />
        {errors.title && <span className="text-sm text-red-500 dark:text-red-300">{errors.title}</span>}
      </Field>

      <Field isCompact={isCompact}>
        <Label htmlFor="content" className={labelClass}>{copy.formContentLabel}<span className="ml-1 text-red-500 dark:text-red-300">*</span></Label>
        <div className="relative">
          <Textarea id="content" value={prompt.content} onChange={(e) => onFieldChange('content', e.target.value)} placeholder={copy.formContentPlaceholder} className={cn(errors.content && 'border-red-500', isCompact ? 'min-h-[200px] pr-20 focus-visible:ring-primary/30' : 'min-h-[250px] pr-20')} required />
          <div className="absolute right-2 top-2 flex gap-1">
            <Button type="button" size="icon" variant="ghost" className={isCompact ? 'hover:bg-accent hover:text-primary' : 'hover:bg-primary/10'} onClick={onOptimize} disabled={isOptimizing || !prompt.content.trim()} title={copy.optimizeButton} aria-label={copy.optimizeButton}>
              {isOptimizing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}<span className="sr-only">{copy.optimizeButton}</span>
            </Button>
          </div>
        </div>
        {errors.content && <span className="text-sm text-red-500 dark:text-red-300">{errors.content}</span>}
        <p className="text-sm text-muted-foreground">{copy.variableTip}</p>
      </Field>

      {afterContent}
      {!isCompact && <Suspense fallback={<Skeleton className="h-16 w-full" />}><VariableInputs content={prompt.content} className="my-4" /></Suspense>}

      <Field isCompact={isCompact}>
        <Label htmlFor="description" className={labelClass}>{copy.formDescriptionLabel}</Label>
        <Textarea id="description" value={prompt.description} onChange={(e) => onFieldChange('description', e.target.value)} placeholder={copy.formDescriptionPlaceholder} className={cn(isCompact ? 'focus-visible:ring-primary/30' : 'min-h-[80px]')} />
      </Field>

      <div className="space-y-2">
        <Label htmlFor="tags" className={labelClass}>{copy.formTagsLabel}</Label>
        <CreatableSelect
          id="tags" isMulti instanceId="tags-select" classNamePrefix="select"
          value={prompt.tags ? prompt.tags.split(',').map((tag) => ({ value: tag, label: tag })) : []}
          onChange={handleTagsChange} options={tagOptions} onCreateOption={handleCreateTagOption}
          placeholder={copy.formTagsPlaceholder} styles={getSelectStyles(isCompact)} theme={getSelectTheme}
        />
      </div>

      <Field isCompact={isCompact}>
        <Label htmlFor="version" className={labelClass}>{copy.formVersionLabel}</Label>
        {isCompact ? (
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">v</span>
            <Input id="version" value={prompt.version} onChange={(e) => onFieldChange('version', e.target.value)} placeholder={copy.formVersionPlaceholder} className="w-32 focus-visible:ring-primary/30" />
          </div>
        ) : (
          <Input id="version" value={prompt.version} onChange={(e) => onFieldChange('version', e.target.value)} placeholder={copy.formVersionPlaceholder} />
        )}
        <p className="text-sm text-muted-foreground">{copy.versionSuggestion}</p>
      </Field>
    </>
  );

  if (isCompact) return <div className={cn('space-y-6 py-4', className)}>{formContent}</div>;

  return (
    <form onSubmit={(e) => { e.preventDefault(); onSubmit(); }} className={cn('space-y-6', className)}>
      {formContent}
      <MotionDiv className="flex gap-4" whileHover={{ scale: 1.01 }} transition={{ duration: 0.2 }}>
        <Button type="submit" disabled={isSubmitting} className="relative">
          {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          <span>{submitLabel || (isSubmitting ? copy.creating : copy.create)}</span>
        </Button>
        <Button type="button" variant="outline" onClick={onCancel}>{cancelLabel || copy.cancel}</Button>
      </MotionDiv>
    </form>
  );
}

export default PromptForm;
