'use client';
import { useState, useEffect, memo } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@clerk/nextjs';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Import as ImportIcon, Heart, Copy, Check } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useLanguage } from '@/contexts/LanguageContext';
import { apiClient } from '@/lib/api-client';
import { useClipboard } from '@/lib/clipboard';

const MEMO_KEYS = ['id', 'title', 'role', 'prompt', 'category', 'likes', 'userLiked'];

function ActionButton({ onClick, disabled, className, ariaLabel, tooltip, children }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button onClick={onClick} variant="ghost" size="icon" disabled={disabled} className={`flex-shrink-0 h-11 w-11 rounded-lg transition-all duration-300 ${className}`} aria-label={ariaLabel}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="top" className="bg-popover text-popover-foreground border border-border shadow-md">
        <p className="font-medium">{tooltip}</p>
      </TooltipContent>
    </Tooltip>
  );
}

function PromptCardComponent({ prompt }) {
  const { toast } = useToast();
  const { t } = useLanguage();
  const router = useRouter();
  const { isSignedIn } = useAuth();
  const { copy, copied } = useClipboard(t?.publicPage?.copySuccess || '已复制', t?.publicPage?.copyError || '复制失败');
  const [isImporting, setIsImporting] = useState(false);
  const [likes, setLikes] = useState(prompt.likes || 0);
  const [hasLiked, setHasLiked] = useState(prompt.userLiked || false);

  useEffect(() => { setLikes(prompt.likes || 0); }, [prompt.likes]);
  useEffect(() => { setHasLiked(Boolean(prompt.userLiked)); }, [prompt.userLiked]);

  if (!t?.publicPage) return null;
  const tp = t.publicPage;

  const handleLike = async () => {
    if (!isSignedIn) {
      toast({ title: '请先登录', description: '登录后才能点赞提示词', variant: 'default' });
      return;
    }
    const prevLikes = likes;
    const prevLiked = hasLiked;
    setLikes((n) => (prevLiked ? Math.max(0, n - 1) : n + 1));
    setHasLiked(!prevLiked);
    try {
      const method = prevLiked ? 'DELETE' : 'POST';
      const url = prevLiked ? `/api/prompts/like?promptId=${encodeURIComponent(prompt.id)}` : '/api/prompts/like';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        ...(method === 'POST' && { body: JSON.stringify({ promptId: prompt.id }) }),
      });
      if (!res.ok) throw new Error(prevLiked ? 'Failed to unlike prompt' : 'Failed to like prompt');
      const data = await res.json();
      setLikes(data.likes);
      setHasLiked(data.liked);
    } catch (error) {
      setLikes(prevLikes);
      setHasLiked(prevLiked);
      toast({ title: prevLiked ? '取消点赞失败' : '点赞失败', description: error.message || '操作失败，请重试', variant: 'destructive' });
    }
  };

  const handleImport = async () => {
    if (!isSignedIn) { router.push('/sign-in'); return; }
    setIsImporting(true);
    try {
      const result = await apiClient.copyPrompt(prompt);
      if (result?.mode === 'approval_required' && result?.change_request?.id) {
        toast({ title: tp.importSuccessTitle, description: tp.importPendingApprovalDescription || '已提交审批请求' });
        router.push(`/prompts/reviews/${result.change_request.id}`);
      } else {
        toast({ title: tp.importSuccessTitle, description: tp.importSuccessDescription });
      }
    } catch (error) {
      toast({ title: tp.importErrorTitle, description: error.message || 'Failed to import prompt', variant: 'destructive' });
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <div className="group">
      <Card className="relative bg-card border border-border hover:border-foreground/40 transition-colors duration-200 hover:-translate-y-0.5 overflow-hidden rounded-xl">
        <div className="absolute inset-0 bg-accent/0 group-hover:bg-accent/40 transition-colors duration-200 pointer-events-none" />
        <CardHeader className="relative z-10 pb-3">
          <div className="flex flex-wrap items-start gap-3">
            <CardTitle className="min-w-0 flex-1 break-words text-lg font-semibold text-card-foreground leading-tight">
              {prompt.title || prompt.role}
            </CardTitle>
            <TooltipProvider>
              <div className="ml-auto flex max-w-full shrink-0 flex-wrap items-center justify-end gap-1">
                <div className="flex items-center gap-0.5">
                  <ActionButton
                    onClick={handleLike}
                    ariaLabel={hasLiked ? '取消点赞' : '点赞'}
                    tooltip={hasLiked ? '已点赞' : '点赞'}
                    className={hasLiked ? 'text-destructive bg-destructive/10' : 'text-muted-foreground hover:bg-destructive/10 hover:text-destructive'}
                  >
                    <Heart className={`h-4 w-4 transition-transform duration-300 ${hasLiked ? 'fill-current' : ''}`} />
                  </ActionButton>
                  <span className="text-xs text-muted-foreground">{likes}</span>
                </div>
                <ActionButton
                  onClick={handleImport}
                  disabled={isImporting}
                  ariaLabel={tp.importTooltip || '导入提示词'}
                  tooltip={tp.importTooltip}
                  className="text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                >
                  <ImportIcon className="h-4 w-4" />
                </ActionButton>
                <ActionButton
                  onClick={() => copy(prompt.prompt)}
                  ariaLabel={copied ? (tp.copied || '已复制') : (tp.copy || '复制提示词')}
                  tooltip={copied ? tp.copiedTooltip : tp.copyTooltip}
                  className={copied ? 'bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-400 hover:bg-green-100 dark:hover:bg-green-900/30' : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'}
                >
                  {copied ? <Check className="h-4 w-4 transition-transform duration-300" /> : <Copy className="h-4 w-4 transition-transform duration-300" />}
                </ActionButton>
              </div>
            </TooltipProvider>
          </div>
          {prompt.category && (
            <div className="mt-3">
              <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-medium bg-secondary text-secondary-foreground border border-border">{prompt.category}</span>
            </div>
          )}
        </CardHeader>
        <CardContent className="relative z-10 pt-0 pb-6">
          <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-line line-clamp-[10]">{prompt.prompt}</p>
        </CardContent>
        <div className="h-px bg-border group-hover:bg-foreground/60 transition-colors duration-200" />
      </Card>
    </div>
  );
}

const arePropsEqual = ({ prompt: a }, { prompt: b }) =>
  (!a && !b) || (Boolean(a && b) && MEMO_KEYS.every((k) => a[k] === b[k]));

export const PromptCard = memo(PromptCardComponent, arePropsEqual);
