'use client';

import { useState, useCallback } from 'react';
import { Loader2, Wand2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { apiClient } from '@/lib/api-client';

export function normalizeTagOptions(data, { includePublic = false } = {}) {
  const list = [
    ...(Array.isArray(data?.team) ? data.team : []),
    ...(Array.isArray(data?.personal) ? data.personal : []),
    ...(includePublic && Array.isArray(data?.public) ? data.public : []),
  ];
  const source = list.length ? list : Array.isArray(data) ? data : [];
  const unique = Array.from(new Map(source.map((tag) => [tag.name, tag])).values());
  return unique.map((tag) => ({ value: tag.name, label: tag.name }));
}

export function usePromptOptimizer({ onError } = {}) {
  const [isOptimizing, setIsOptimizing] = useState(false);
  const [optimizedContent, setOptimizedContent] = useState('');
  const [showOptimizeModal, setShowOptimizeModal] = useState(false);

  const optimize = useCallback(async (content) => {
    if (!content?.trim()) return;
    setIsOptimizing(true);
    setOptimizedContent('');
    setShowOptimizeModal(true);
    try {
      const response = await apiClient.generate(content);
      if (!response.ok) throw new Error('Optimize failed');
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let tempContent = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        for (const line of decoder.decode(value).split('\n').filter((l) => l.trim())) {
          try {
            const jsonStr = line.replace(/^data: /, '').trim();
            if (!jsonStr || jsonStr === '[DONE]') continue;
            const delta = JSON.parse(jsonStr);
            if (delta.choices?.[0]?.delta?.content) {
              tempContent += delta.choices[0].delta.content;
              setOptimizedContent(tempContent);
            }
          } catch (error) {
            console.error('Optimize parse error:', error);
          }
        }
      }
    } catch (error) {
      onError?.(error);
    } finally {
      setIsOptimizing(false);
    }
  }, [onError]);

  return { isOptimizing, optimizedContent, setOptimizedContent, showOptimizeModal, setShowOptimizeModal, optimize };
}

export function OptimizePreviewModal({ open, onOpenChange, content, onChangeContent, isOptimizing = false, onApply, onCancel, copy }) {
  if (!copy) return null;
  const handleCancel = onCancel || (() => onOpenChange(false));
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl max-h-[90vh]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Wand2 className="h-5 w-5 text-primary" />
            {copy.optimizePreviewTitle}
          </DialogTitle>
        </DialogHeader>
        <div className="relative min-h-[200px] max-h-[60vh] overflow-y-auto rounded-lg border p-1">
          {isOptimizing && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/80 backdrop-blur-sm">
              <div className="flex flex-col items-center gap-3">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
                <p className="text-sm text-muted-foreground">{copy.optimizePlaceholder}</p>
              </div>
            </div>
          )}
          {onChangeContent ? (
            <Textarea
              value={content}
              onChange={(event) => onChangeContent(event.target.value)}
              className="min-h-[200px] w-full resize-none border-0 focus-visible:ring-0"
              placeholder={isOptimizing ? '' : copy.optimizePlaceholder}
            />
          ) : (
            <div className="whitespace-pre-wrap p-3 text-sm leading-relaxed">
              {content || copy.optimizePlaceholder}
            </div>
          )}
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={handleCancel}>{copy.cancel}</Button>
          <Button onClick={onApply} disabled={!content.trim()} className="gap-2">
            <Wand2 className="h-4 w-4" />
            {copy.applyOptimization}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
